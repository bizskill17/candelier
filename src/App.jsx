import { Routes, Route } from 'react-router-dom';
import FailedContacts from './pages/whatsapp/FailedContacts';
import WhatsAppPage from './pages/whatsapp/WhatsAppPage';
import EnquiriesPage from './pages/crm/EnquiriesPage';
import EnquirySettings from './pages/crm/EnquirySettings';
import ClientRequests from './pages/crm/ClientRequests';
import Layout from './components/Layout';
import TasksPage from './pages/tasks/TasksPage';
import SettingsPage from './pages/SettingsPage';
import Dashboard from './pages/Dashboard';
import MasterPage from './pages/MasterPage';
import NotFound from './pages/NotFound';
import MaterialsPage from './pages/materials/MaterialsPage';
import ItemFieldsPage from './pages/materials/ItemFieldsPage';
import OrdersPage from './pages/orders/OrdersPage';
import BoqPage from './pages/boq/BoqPage';
import BoqMaster from './pages/boq/BoqMaster';
import DispatchList from './pages/orders/DispatchList';
import SampleOut from './pages/stores/SampleOut';
import JobWorkPage from './pages/stores/JobWorkPage';
import SamplesPage from './pages/stores/SamplesPage';
import PendingBoq from './pages/orders/PendingBoq';
import ProductionPage from './pages/orders/ProductionPage';
import DocsPage from './pages/stores/DocsPage';
import OpeningStock from './pages/stores/OpeningStock';
import InventoryPage from './pages/stores/InventoryPage';
import LeadsPage from './pages/crm/LeadsPage';
import ContactsPage from './pages/crm/ContactsPage';
import FollowUps from './pages/crm/FollowUps';
import FollowUpLogs from './pages/crm/FollowUpLogs';
import { menu } from './config/menu';
import { useAuth } from './auth/AuthContext';
import { CatalogProvider } from './lib/catalog';

const mod = (key) => menu.flatMap((g) => g.items).find((i) => i.key === key);

export default function App() {
  const { isAdmin } = useAuth();
  return (
    <CatalogProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="whatsapp-failed" element={<FailedContacts />} />
          <Route path="whatsapp" element={<WhatsAppPage key="campaigns" />} />
          <Route path="whatsapp-settings" element={<WhatsAppPage key="settings" settings />} />
          <Route path="client-requests/:type" element={<ClientRequests />} />
          <Route path="enquiries" element={<EnquiriesPage />} />
          <Route path="enquiry-settings" element={<EnquirySettings />} />
          <Route path="enquiry-sync-history" element={<EnquirySettings historyOnly />} />
          <Route path="contacts/*" element={<ContactsPage />} />
          <Route path="customers" element={<ContactsPage customers />} />
          <Route path="leads/*" element={<LeadsPage />} />
          <Route path="follow-ups" element={<FollowUps />} />
          <Route path="followup-logs" element={<FollowUpLogs />} />
          <Route path="orders/*" element={<OrdersPage />} />
          <Route path="pending-material-issue" element={<BoqMaster pendingIssue />} />
          <Route path="boq-master" element={<BoqMaster />} />
          <Route path="boq/*" element={<BoqPage />} />
          <Route path="production-in-progress" element={<ProductionPage key="in-progress" status="In Progress" />} />
          <Route path="ready-to-dispatch" element={<ProductionPage key="complete" status="Complete" />} />
          <Route path="dispatches" element={<DispatchList />} />
          <Route path="sample-material-out" element={<SampleOut />} />
          <Route path="job-work/*" element={<JobWorkPage />} />
          <Route path="sample-inventory" element={<SamplesPage key="inventory"/>}/>
          <Route path="sample-issues" element={<SamplesPage key="history" history/>}/>
          <Route path="sample-order-issues" element={<SamplesPage key="order-history" history orderHistory/>}/>
          <Route path="pending-drawing" element={<PendingBoq drawing key="drawing"/>}/>
          <Route path="pending-boq" element={<PendingBoq />} />
          <Route path="opening-stock" element={<OpeningStock />} />
          <Route path="material-in/*" element={<DocsPage key="material-in" type="material-in" />} />
          <Route path="material-issue/*" element={<DocsPage key="material-issue" type="material-issue" />} />
          <Route path="damage/*" element={<DocsPage key="damage" type="damage" />} />
          <Route path="tasks/*" element={<TasksPage />} />
          <Route path="inventory" element={<InventoryPage key="inventory" />} />
          <Route path="no-stock" element={<InventoryPage key="no-stock" noStock />} />
          <Route path="material-categories" element={<MasterPage key="material_categories" module={mod('material_categories')} />} />
          <Route path="materials" element={<MaterialsPage />} />
          <Route path="item-fields" element={<ItemFieldsPage />} />
          {['suppliers', 'transporters'].map((k) => (
            <Route key={k} path={k} element={<MasterPage key={k} module={mod(k)} />} />
          ))}
          <Route path="lead-sources" element={<MasterPage key="lead_sources" module={mod('lead_sources')} />} />
          <Route path="client-categories" element={<MasterPage key="client_categories" module={mod('client_categories')} />} />
          <Route path="states" element={<MasterPage key="states" module={mod('states')} />} />
          <Route path="settings" element={isAdmin ? <SettingsPage /> : <NotFound />} />
          <Route path="users" element={isAdmin ? <MasterPage key="users" module={mod('users')} /> : <NotFound />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </CatalogProvider>
  );
}
