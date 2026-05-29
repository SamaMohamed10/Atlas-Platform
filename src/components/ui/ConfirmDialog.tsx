import React from 'react';
import { Button } from './Button';
import { Modal } from './Modal';

type ConfirmDialogProps = {
  open: boolean;
  title?: string;
  description?: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onClose: () => void;
  danger?: boolean;
};

export function ConfirmDialog({ open, title, description, confirmLabel = 'Confirm', onConfirm, onClose, danger = false }: ConfirmDialogProps) {
  return (
    <Modal open={open} onClose={onClose} showCloseButton={false} className="w-full max-w-md">
      <div className="relative">
        <div className="flex items-start justify-between mb-2">
          <div>
            {title && <h3 className="text-sm font-semibold text-slate-100">{title}</h3>}
            {description && <p className="text-[12px] text-slate-400 mt-1">{description}</p>}
          </div>
          <button onClick={onClose} className="text-xs text-slate-400 hover:text-slate-200">Close</button>
        </div>

        <div className="flex items-center justify-end gap-3 mt-4">
          <Button variant="ghost" size="sm" onClick={onClose}>Cancel</Button>
          <Button variant={danger ? 'danger' : 'primary'} size="sm" onClick={onConfirm} className={danger ? 'bg-rose-600 hover:bg-rose-700' : ''}>{confirmLabel}</Button>
        </div>
      </div>
    </Modal>
  );
}

export default ConfirmDialog;
