// Parasol escrow program (D35): one escrow per backer share (bid) or per request deposit (deposit), the
// same lifecycle as the EscrowPort in packages/core/src/escrow.ts.
//
// Who signs (D22, D27):
// - the Parasol admin key creates escrows and may register extra parties before a dispute opens;
// - the funder signs funding in their own wallet, and must be the escrow's receiver (the backer of a bid,
//   the buyer of a deposit), with the full amount (D5);
// - the resolver key releases the whole balance to the receiver, or opens a dispute with the evidence hash;
// - the arbiter signs resolutions in their own wallet.
//
// What the program enforces on chain, beyond the Trustless Work escrows of D8:
// - a release pays only the receiver;
// - a resolution pays only the receiver and the parties registered on the escrow, never a Parasol key,
//   and its amounts must add up to the whole balance (SPEC §13 checks move from our service to the chain);
// - the party list freezes once a dispute opens, so the arbiter cannot route funds to a new address.
//
// Money is u64 base units of the mint (6 decimals for USDC); there is no floating point (SPEC §1).
use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

declare_id!("Av9h53bHjond4z9MqcSjZBcu5nSq4A2z6MQuVmi3Qg4k");

pub const MAX_PARTIES: usize = 16;
pub const MAX_ID_LEN: usize = 64;
pub const MAX_TITLE_LEN: usize = 96;
pub const MAX_EVIDENCE_LEN: usize = 96;

pub const STATUS_CREATED: u8 = 0;
pub const STATUS_FUNDED: u8 = 1;
pub const STATUS_DISPUTED: u8 = 2;
pub const STATUS_RELEASED: u8 = 3;
pub const STATUS_RESOLVED: u8 = 4;

#[program]
pub mod parasol_escrow {
    use super::*;

    pub fn create(ctx: Context<Create>, args: CreateArgs) -> Result<()> {
        require!(args.amount > 0, EscrowError::ZeroAmount);
        require!(args.kind <= 1, EscrowError::BadKind);
        require!(args.engagement_id.len() <= MAX_ID_LEN, EscrowError::TooLong);
        require!(args.title.len() <= MAX_TITLE_LEN, EscrowError::TooLong);
        require!(args.parties.len() < MAX_PARTIES, EscrowError::TooManyParties);
        let admin = ctx.accounts.admin.key();
        let roles = [admin, args.resolver, args.arbiter];
        require!(admin != args.resolver && admin != args.arbiter && args.resolver != args.arbiter, EscrowError::RolesNotDistinct);
        require!(!roles.contains(&args.receiver), EscrowError::RoleAsParty);
        for p in args.parties.iter() {
            require!(!roles.contains(p), EscrowError::RoleAsParty);
        }

        let e = &mut ctx.accounts.escrow;
        e.admin = admin;
        e.resolver = args.resolver;
        e.arbiter = args.arbiter;
        e.receiver = args.receiver;
        e.mint = ctx.accounts.mint.key();
        e.vault = ctx.accounts.vault.key();
        e.engagement_hash = args.engagement_hash;
        e.engagement_id = args.engagement_id;
        e.title = args.title;
        e.kind = args.kind;
        e.status = STATUS_CREATED;
        e.amount = args.amount;
        e.funded = 0;
        e.evidence = String::new();
        e.parties = Vec::new();
        for p in args.parties {
            if p != e.receiver && !e.parties.contains(&p) {
                e.parties.push(p);
            }
        }
        e.payouts = Vec::new();
        e.bump = ctx.bumps.escrow;
        e.vault_bump = ctx.bumps.vault;
        Ok(())
    }

    pub fn fund(ctx: Context<Fund>, amount: u64) -> Result<()> {
        let e = &ctx.accounts.escrow;
        require!(e.status == STATUS_CREATED, EscrowError::BadStatus);
        require!(amount == e.amount, EscrowError::NotFullAmount);
        require_keys_eq!(ctx.accounts.funder.key(), e.receiver, EscrowError::NotReceiver);
        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.key(),
                Transfer {
                    from: ctx.accounts.funder_token.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                    authority: ctx.accounts.funder.to_account_info(),
                },
            ),
            amount,
        )?;
        let e = &mut ctx.accounts.escrow;
        e.funded = amount;
        e.status = STATUS_FUNDED;
        Ok(())
    }

    pub fn release_to_receiver(ctx: Context<Release>, evidence: String) -> Result<()> {
        require!(evidence.len() <= MAX_EVIDENCE_LEN, EscrowError::TooLong);
        let e = &ctx.accounts.escrow;
        require!(e.status == STATUS_FUNDED, EscrowError::BadStatus);
        require_keys_eq!(ctx.accounts.resolver.key(), e.resolver, EscrowError::NotResolver);
        require_keys_eq!(ctx.accounts.receiver_token.owner, e.receiver, EscrowError::NotReceiver);
        let amount = e.funded;
        pay(&ctx.accounts.escrow, &ctx.accounts.vault, &ctx.accounts.receiver_token.to_account_info(), &ctx.accounts.token_program, amount)?;
        let e = &mut ctx.accounts.escrow;
        e.payouts = vec![Payout { to: e.receiver, amount }];
        e.funded = 0;
        e.status = STATUS_RELEASED;
        e.evidence = evidence;
        Ok(())
    }

    pub fn open_dispute(ctx: Context<Dispute>, evidence: String) -> Result<()> {
        require!(evidence.len() <= MAX_EVIDENCE_LEN, EscrowError::TooLong);
        let e = &mut ctx.accounts.escrow;
        require!(e.status == STATUS_FUNDED, EscrowError::BadStatus);
        require_keys_eq!(ctx.accounts.resolver.key(), e.resolver, EscrowError::NotResolver);
        e.status = STATUS_DISPUTED;
        e.evidence = evidence;
        Ok(())
    }

    pub fn add_parties(ctx: Context<AddParties>, parties: Vec<Pubkey>) -> Result<()> {
        let e = &mut ctx.accounts.escrow;
        require!(e.status == STATUS_CREATED || e.status == STATUS_FUNDED, EscrowError::PartiesFrozen);
        require_keys_eq!(ctx.accounts.admin.key(), e.admin, EscrowError::NotAdmin);
        let roles = [e.admin, e.resolver, e.arbiter];
        for p in parties {
            require!(!roles.contains(&p), EscrowError::RoleAsParty);
            if p != e.receiver && !e.parties.contains(&p) {
                require!(e.parties.len() + 1 < MAX_PARTIES, EscrowError::TooManyParties);
                e.parties.push(p);
            }
        }
        Ok(())
    }

    /// Remaining accounts: one token account per amount, in the same order; each must hold the escrow's
    /// mint and belong to the receiver or a registered party.
    pub fn resolve<'info>(ctx: Context<'info, Resolve<'info>>, amounts: Vec<u64>) -> Result<()> {
        let e = &ctx.accounts.escrow;
        require!(e.status == STATUS_DISPUTED, EscrowError::BadStatus);
        require_keys_eq!(ctx.accounts.arbiter.key(), e.arbiter, EscrowError::NotArbiter);
        require!(!amounts.is_empty(), EscrowError::NoRecipients);
        require!(amounts.len() <= MAX_PARTIES, EscrowError::TooManyParties);
        require!(amounts.len() == ctx.remaining_accounts.len(), EscrowError::AccountsMismatch);
        let mut sum: u64 = 0;
        for a in amounts.iter() {
            require!(*a > 0, EscrowError::ZeroAmount);
            sum = sum.checked_add(*a).ok_or(EscrowError::Overflow)?;
        }
        require!(sum == e.funded, EscrowError::SumNotBalance);

        let mut payouts: Vec<Payout> = Vec::with_capacity(amounts.len());
        for (i, info) in ctx.remaining_accounts.iter().enumerate() {
            require!(info.is_writable, EscrowError::AccountsMismatch);
            require_keys_eq!(*info.owner, token::ID, EscrowError::NotTokenAccount);
            let owner = {
                let data = info.try_borrow_data()?;
                let ta = TokenAccount::try_deserialize(&mut &data[..])?;
                require_keys_eq!(ta.mint, e.mint, EscrowError::WrongMint);
                ta.owner
            };
            require!(owner == e.receiver || e.parties.contains(&owner), EscrowError::NotAParty);
            pay(e, &ctx.accounts.vault, info, &ctx.accounts.token_program, amounts[i])?;
            payouts.push(Payout { to: owner, amount: amounts[i] });
        }
        let e = &mut ctx.accounts.escrow;
        e.payouts = payouts;
        e.funded = 0;
        e.status = STATUS_RESOLVED;
        Ok(())
    }
}

fn pay<'info>(
    e: &Account<'info, Escrow>,
    vault: &Account<'info, TokenAccount>,
    to: &AccountInfo<'info>,
    token_program: &Program<'info, Token>,
    amount: u64,
) -> Result<()> {
    let seeds: &[&[u8]] = &[b"escrow", e.admin.as_ref(), e.engagement_hash.as_ref(), &[e.bump]];
    token::transfer(
        CpiContext::new_with_signer(
            token_program.key(),
            Transfer { from: vault.to_account_info(), to: to.clone(), authority: e.to_account_info() },
            &[seeds],
        ),
        amount,
    )
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct CreateArgs {
    pub engagement_hash: [u8; 32],
    pub engagement_id: String,
    pub title: String,
    pub kind: u8,
    pub amount: u64,
    pub resolver: Pubkey,
    pub arbiter: Pubkey,
    pub receiver: Pubkey,
    pub parties: Vec<Pubkey>,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, InitSpace)]
pub struct Payout {
    pub to: Pubkey,
    pub amount: u64,
}

#[account]
#[derive(InitSpace)]
pub struct Escrow {
    pub admin: Pubkey,
    pub resolver: Pubkey,
    pub arbiter: Pubkey,
    pub receiver: Pubkey,
    pub mint: Pubkey,
    pub vault: Pubkey,
    pub engagement_hash: [u8; 32],
    #[max_len(MAX_ID_LEN)]
    pub engagement_id: String,
    #[max_len(MAX_TITLE_LEN)]
    pub title: String,
    pub kind: u8,
    pub status: u8,
    pub amount: u64,
    pub funded: u64,
    #[max_len(MAX_EVIDENCE_LEN)]
    pub evidence: String,
    #[max_len(MAX_PARTIES)]
    pub parties: Vec<Pubkey>,
    #[max_len(MAX_PARTIES)]
    pub payouts: Vec<Payout>,
    pub bump: u8,
    pub vault_bump: u8,
}

#[derive(Accounts)]
#[instruction(args: CreateArgs)]
pub struct Create<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(
        init,
        payer = admin,
        space = 8 + Escrow::INIT_SPACE,
        seeds = [b"escrow", admin.key().as_ref(), args.engagement_hash.as_ref()],
        bump
    )]
    pub escrow: Account<'info, Escrow>,
    pub mint: Account<'info, Mint>,
    #[account(
        init,
        payer = admin,
        seeds = [b"vault", escrow.key().as_ref()],
        bump,
        token::mint = mint,
        token::authority = escrow
    )]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Fund<'info> {
    pub funder: Signer<'info>,
    #[account(mut, token::mint = escrow.mint, token::authority = funder)]
    pub funder_token: Account<'info, TokenAccount>,
    #[account(mut, has_one = vault)]
    pub escrow: Account<'info, Escrow>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct Release<'info> {
    pub resolver: Signer<'info>,
    #[account(mut, has_one = vault)]
    pub escrow: Account<'info, Escrow>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = escrow.mint)]
    pub receiver_token: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct Dispute<'info> {
    pub resolver: Signer<'info>,
    #[account(mut)]
    pub escrow: Account<'info, Escrow>,
}

#[derive(Accounts)]
pub struct AddParties<'info> {
    pub admin: Signer<'info>,
    #[account(mut)]
    pub escrow: Account<'info, Escrow>,
}

#[derive(Accounts)]
pub struct Resolve<'info> {
    pub arbiter: Signer<'info>,
    #[account(mut, has_one = vault)]
    pub escrow: Account<'info, Escrow>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[error_code]
pub enum EscrowError {
    #[msg("escrow amount must be positive")]
    ZeroAmount,
    #[msg("kind must be 0 (bid) or 1 (deposit)")]
    BadKind,
    #[msg("text field too long")]
    TooLong,
    #[msg("too many parties")]
    TooManyParties,
    #[msg("admin, resolver and arbiter must be distinct keys")]
    RolesNotDistinct,
    #[msg("a Parasol key cannot be a party to an escrow")]
    RoleAsParty,
    #[msg("the escrow is not in the status this action needs")]
    BadStatus,
    #[msg("fund the full amount in one transaction (D5)")]
    NotFullAmount,
    #[msg("only the receiver may fund or be released to")]
    NotReceiver,
    #[msg("signer is not this escrow's resolver")]
    NotResolver,
    #[msg("signer is not this escrow's arbiter")]
    NotArbiter,
    #[msg("signer is not this escrow's admin")]
    NotAdmin,
    #[msg("parties freeze once a dispute opens")]
    PartiesFrozen,
    #[msg("a resolution needs at least one recipient")]
    NoRecipients,
    #[msg("one writable token account per amount")]
    AccountsMismatch,
    #[msg("amount overflow")]
    Overflow,
    #[msg("DistributionsMustEqualEscrowBalance")]
    SumNotBalance,
    #[msg("recipient is not a token account")]
    NotTokenAccount,
    #[msg("recipient token account holds another mint")]
    WrongMint,
    #[msg("recipient is not a party to this protection")]
    NotAParty,
}
