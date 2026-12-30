import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { DemoBanner } from './DemoBanner';

export function Layout() {
    const [open, setOpen] = useState(false);
    return (
         <div className="min-h-screen bg-slate-50">
            <Sidebar open={open} onClose={() => setOpen(false)} />
            <div className="lg:mr-64">

                <DemoBanner />
                <Topbar onMenu={() => setOpen(true)} />
                <main className="p-4 lg:p-7">
                    <Outlet />
                </main>

            </div>
         </div>
    );
}
