'use client';

import { Toaster as SonnerToaster, toast as sonnerToast } from 'sonner';

export function Toaster() {
  return (
    <SonnerToaster
      position="top-right"
      richColors
      closeButton
      toastOptions={{
        className: 'font-sans',
        style: {
          borderRadius: '0.75rem',
        },
      }}
    />
  );
}

export const toast = {
  success: (msg: string) => sonnerToast.success(msg, { id: `success-${msg}` }),
  error: (msg: string) => sonnerToast.error(msg, { id: `error-${msg}` }),
  info: (msg: string) => sonnerToast.info(msg, { id: `info-${msg}` }),
  warning: (msg: string) => sonnerToast.warning(msg, { id: `warning-${msg}` }),
};