import { useEffect, useRef } from 'react';
import { RangeSlider } from '@/components/liquid-glass/controls/RangeSlider';
import { SWITCH_ON_COLOR } from '@/lib/switchShape';
import { useStableCallback } from '@/lib/useStableCallback';

const MAX_GB = 20;
// A drag passes many sizes. Only the one it rests on is saved.
const SAVE_AFTER_MS = 600;

interface StorageSliderProps {
  label: string;
  gigabytes: number;
  onShow: (gigabytes: number) => void;
  onSave: (gigabytes: number) => void;
}

export function StorageSlider({ label, gigabytes, onShow, onSave }: StorageSliderProps) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const save = useStableCallback(onSave);

  useEffect(() => () => clearTimeout(timer.current), []);

  function change(next: number): void {
    onShow(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => save(next), SAVE_AFTER_MS);
  }

  return (
    // The row above already shows the kit's label.
    <div className="-mb-1 pt-2 *:max-w-none! [&_label]:sr-only">
      {/* The server can be set to more than the slider offers. */}
      <RangeSlider label={label} showValue={false} min={1} max={Math.max(MAX_GB, Math.ceil(gigabytes))} value={gigabytes} color={SWITCH_ON_COLOR} lensScale={0.8} onChange={change} />
    </div>
  );
}
