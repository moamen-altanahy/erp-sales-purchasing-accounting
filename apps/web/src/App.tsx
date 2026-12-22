import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthGuard, PermissionGuard } from './components/Guard';
import { Layout } from './components/Layout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Companies from './pages/Companies';
import Users from './pages/Users';
import Roles from './pages/Roles';
import Customers from './pages/Customers';
import Products from './pages/Products';
import Invoices from './pages/Invoices';
import InvoiceForm from './pages/InvoiceForm';
import Payments from './pages/Payments';
import Suppliers from './pages/Suppliers';
import Purchases from './pages/Purchases';
import Returns from './pages/Returns';
import Inventory from './pages/Inventory';
import Accounts from './pages/Accounts';
import Journal from './pages/Journal';
import Reports from './pages/Reports';
import Analytics from './pages/Analytics';
import ActivityLog from './pages/ActivityLog';
import Status from './pages/Status';
import Demo from './pages/Demo';

export function App() {
    return (
        <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/status" element={<Status />} />
            <Route path="/demo" element={<Demo />} />
            <Route
                element={
                    <AuthGuard>
                        <Layout />
                    </AuthGuard>
                }
            >
                <Route index element={<Dashboard />} />
                <Route path="/companies" element={<PermissionGuard permission="companies.read"><Companies /></PermissionGuard>} />
                <Route path="/users" element={<PermissionGuard permission="users.read"><Users /></PermissionGuard>} />
                <Route path="/roles" element={<PermissionGuard permission="roles.read"><Roles /></PermissionGuard>} />
                <Route path="/customers" element={<PermissionGuard permission="customers.read"><Customers /></PermissionGuard>} />
                <Route path="/products" element={<PermissionGuard permission="products.read"><Products /></PermissionGuard>} />
                <Route path="/invoices" element={<PermissionGuard permission="invoices.read"><Invoices /></PermissionGuard>} />
                <Route path="/invoices/new" element={<PermissionGuard permission="invoices.write"><InvoiceForm /></PermissionGuard>} />
                <Route path="/payments" element={<PermissionGuard permission="payments.read"><Payments /></PermissionGuard>} />
                <Route path="/suppliers" element={<PermissionGuard permission="suppliers.read"><Suppliers /></PermissionGuard>} />
                <Route path="/purchases" element={<PermissionGuard permission="purchases.read"><Purchases /></PermissionGuard>} />
                <Route path="/returns" element={<PermissionGuard permission="returns.read"><Returns /></PermissionGuard>} />
                <Route path="/inventory" element={<PermissionGuard permission="inventory.read"><Inventory /></PermissionGuard>} />
                <Route path="/accounts" element={<PermissionGuard permission="accounts.read"><Accounts /></PermissionGuard>} />
                <Route path="/journal" element={<PermissionGuard permission="entries.read"><Journal /></PermissionGuard>} />
                <Route path="/reports" element={<PermissionGuard permission="reports.sales"><Reports /></PermissionGuard>} />
                <Route path="/analytics" element={<PermissionGuard permission="reports.sales"><Analytics /></PermissionGuard>} />
                <Route path="/activity" element={<PermissionGuard permission="audit.read"><ActivityLog /></PermissionGuard>} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
    );
}
