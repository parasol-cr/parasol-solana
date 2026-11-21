'use client';
import { useState } from 'react';
import { Checkbox, Field, Input, Select } from '../../components/Field';

export function FieldDemo() {
  const [rate, setRate] = useState('650');
  const [ok, setOk] = useState(false);
  const tooHigh = Number(rate) > 500;
  return (
    <div className="ps-grid-3">
      <Field label="Capacity" hint="Test USDC you lock in your own escrow.">
        {(p) => <Input {...p} defaultValue="40000" inputMode="decimal" />}
      </Field>
      <Field label="Rate (bps a year)" error={tooHigh ? 'The buyer accepts at most 500 bps.' : undefined}>
        {(p) => <Input {...p} value={rate} onChange={(e) => setRate(e.target.value)} type="number" />}
      </Field>
      <Field label="Template">
        {(p) => (
          <Select {...p} defaultValue="wildfire.perimeter">
            <option value="wildfire.perimeter">Wildfire perimeter</option>
            <option value="rain.rolling_max">Rain rolling maximum</option>
            <option value="quake.magnitude_radius">Earthquake magnitude</option>
          </Select>
        )}
      </Field>
      <Checkbox checked={ok} onChange={(e) => setOk(e.target.checked)} label="I read the basis risk" />
    </div>
  );
}
