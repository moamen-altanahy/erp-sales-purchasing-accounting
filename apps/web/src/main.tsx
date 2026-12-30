import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import './index.css';
import { App } from './App';
import { AuthProvider } from './lib/auth';
import { LanguageProvider } from './lib/i18n';

const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
    <React.StrictMode>
        <QueryClientProvider client={queryClient}>
            <BrowserRouter>
                <LanguageProvider>
                <AuthProvider>
                    <App />
                    <Toaster position="top-center" richColors />
                </AuthProvider>
                </LanguageProvider>
            </BrowserRouter>
        </QueryClientProvider>
    </React.StrictMode>,
);
