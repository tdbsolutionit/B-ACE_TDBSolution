import type { Metadata } from 'next';
import './globals.css';
import './login.css';
import { AuthProvider } from '@/lib/auth';
import { RealtimeProvider } from '@/lib/realtime';
import { Toaster } from '@/components/ui/toast';
import { ChatProvider } from '@/lib/chat';
import { ChatWidget } from '@/components/chat/chat-widget';

export const metadata: Metadata = {
  title: 'B-ACE SME',
  description: 'CRM cho doanh nghiệp Việt Nam',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <body>
        <AuthProvider>
          <RealtimeProvider>
            <ChatProvider>
              {children}
              <ChatWidget />
            </ChatProvider>
          </RealtimeProvider>
        </AuthProvider>
        <Toaster />
      </body>
    </html>
  );
}
