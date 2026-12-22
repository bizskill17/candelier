// The left menu. Quantities only: no rates or prices anywhere.
import {
  Settings, LayoutDashboard, FilePlus2, ListOrdered, Truck, ClipboardList, PackageOpen, PackagePlus, PackageMinus,
  AlertOctagon, UserPlus, Contact, PhoneCall, Megaphone, MapPin, ScrollText, Warehouse, Boxes, ListChecks, Tags, Handshake, Building2, Send, UserCog,
} from 'lucide-react';

export const menu = [
  {
    items: [
      { key: 'dashboard', label: 'Dashboard', path: '/', icon: LayoutDashboard },
    ],
  },
  {heading:'Client Requests',items:[
    {key:'pending-send-design',label:'Pending Send Design',path:'/client-requests/design',icon:Send,roles:['Admin','Sales']},
    {key:'pending-send-quotation',label:'Pending Send Quotation',path:'/client-requests/quotation',icon:ScrollText,roles:['Admin','Sales']},
  ]},
  {heading:'Instagram',items:[
    {key:'enquiries',label:'Instagram Inbox',path:'/enquiries',icon:ClipboardList,description:'Qualify incoming enquiries before adding Contacts or Leads.'},
    {key:'enquiry-sync-history',label:'Sync History',path:'/enquiry-sync-history',icon:ScrollText},
    {key:'enquiry-settings',label:'Google Sheets Connection',path:'/enquiry-settings',icon:ListChecks,adminOnly:true},
  ]},
  {
    heading: 'Contacts',
    items: [
      { key: 'contacts', label: 'All Contacts', path: '/contacts', icon: Contact, description: 'All relationships and contact follow-ups.' },
      { key: 'followup-logs', label: 'Follow Up Log', path: '/followup-logs', icon: ScrollText, description: 'Every follow-up entered, with filters.' },
      { key: 'client_categories', label: 'Contact Categories', path: '/client-categories', icon: Tags, description: 'Groups of customers: Architect, Hotel, Dealer…' },
      { key: 'states', label: 'States', path: '/states', icon: MapPin, description: 'States used on contacts.' },
    ],
  },
  {
    heading: 'WhatsApp',
    items: [
      { key: 'whatsapp', label: 'WhatsApp Campaigns', path: '/whatsapp', icon: Send, adminOnly: true, description: 'Send selected contacts template messages through Red Lava and track results.' },
      { key: 'whatsapp-failed', label: 'Failed Contacts', path: '/whatsapp-failed', icon: AlertOctagon, adminOnly: true, description: 'Latest unresolved failures per Contact, status checks and retargeting.' },
      { key: 'whatsapp-settings', label: 'Red Lava Settings', path: '/whatsapp-settings', icon: Send, adminOnly: true },
    ],
  },
  {
    heading: 'Leads',
    items: [
      { key: 'leads-add', label: 'Add Lead', path: '/leads/new', icon: UserPlus, description: 'A specific requirement linked to a Contact.' },
      { key: 'leads', label: 'All Leads', path: '/leads/all', icon: Contact, description: 'Requirements with Hot, Warm or Cold priority from history.' },
      { key: 'follow-ups', label: 'Lead Follow-ups', path: '/follow-ups', icon: PhoneCall, description: 'Follow-ups for all open Leads, including Hot, Warm and Cold.' },
      { key: 'lead_sources', label: 'Lead Sources', path: '/lead-sources', icon: Megaphone, description: 'Where leads come from: Instagram Ads, Walk-in…' },
    ],
  },
  {
    heading: 'Orders',
    items: [
      { key: 'customers', label: 'Customers', path: '/customers', icon: Handshake, description: 'Contacts with confirmed non-cancelled orders.' },
      { key: 'orders-add', label: 'Add Order', path: '/orders/new', icon: FilePlus2, description: 'Enter a new order with its items.' },
      { key: 'orders-master', label: 'Order Master', path: '/orders/all', icon: ListOrdered, description: 'Every order; open an item for its BOQ and dispatch.' },
      { key: 'item-fields', label: 'Order Item Fields', path: '/item-fields', icon: ListChecks, adminOnly: true, description: 'Your own list of details for each order item (Area, Size, Glass Colour…).' },
    ],
  },
  {
    heading: 'BOQ',
    items: [
      {key:'pending-drawing',label:'Pending Drawing',path:'/pending-drawing',icon:ClipboardList,description:'Upload each order item drawing before preparing the BOQ.'},
      { key: 'pending-boq', label: 'Pending BOQ', path: '/pending-boq', icon: ClipboardList, description: 'Order items with no BOQ or a Draft BOQ.' },
      { key: 'boq-master', label: 'Orders with BOQ', path: '/boq-master', icon: ClipboardList, description: 'Draft and Final BOQs for every order item.' },
    ],
  },
  {
    heading: 'Issue',
    items: [
      { key: 'pending-material-issue', label: 'Pending Material Issue', path: '/pending-material-issue', icon: ClipboardList, description: 'Final BOQs with quantities remaining to issue.' },
      { key: 'material-issue', label: 'Material Issue', path: '/material-issue', icon: PackageMinus, description: 'Issue material against order items.' },
      { key: 'damage', label: 'Damage', path: '/damage', icon: AlertOctagon, description: 'Broken, defective or lost material.' },
    ],
  },
  {
    heading: 'Production',
    items: [
      { key: 'production-in-progress', label: 'Production In Progress', path: '/production-in-progress', icon: PackageOpen, description: 'Issued order items currently in production.' },
    ],
  },
  {
    heading: 'Dispatch',
    items: [
      { key: 'ready-to-dispatch', label: 'Ready to Dispatch', path: '/ready-to-dispatch', icon: Truck, description: 'Completed order items awaiting dispatch.' },
      { key: 'dispatches', label: 'Dispatch Master', path: '/dispatches', icon: Truck, description: 'Order and direct dispatches.' },
      { key: 'transporters', label: 'Transporters', path: '/transporters', icon: Send, description: 'Used when dispatching.' },
    ],
  },
  {
    heading: 'Stock',
    items: [
      { key: 'material_categories', label: 'Material Categories', path: '/material-categories', icon: Boxes, description: 'Categories used to organise materials.' },
      { key: 'materials', label: 'Materials', path: '/materials', icon: Boxes, description: 'Materials and their categories.' },
      { key: 'inventory', label: 'Inventory', path: '/inventory', icon: Warehouse, description: 'Stock per material.' },
      { key: 'no-stock', permissionKey: 'inventory', label: 'Out of Stock', path: '/no-stock', icon: PackageMinus },
    ],
  },
  {
    heading: 'Purchase',
    items: [
      { key: 'material-in', label: 'Material In', path: '/material-in', icon: PackagePlus, description: 'Material purchased or received as samples.' },
      { key: 'suppliers', label: 'Suppliers', path: '/suppliers', icon: Building2, description: 'Parties who supply material.' },
    ],
  },
  {
    heading: 'Sample',
    items: [
      { key: 'sample-material-in', permissionKey: 'material-in', label: 'Sample Material In', path: '/material-in/new/sample', icon: PackagePlus },
      {key:'sample-material-out',permissionKey:'sample-issues',label:'Add Material Out - Sample',path:'/sample-material-out',icon:PackageMinus},
      {key:'sample-inventory',label:'Sample Inventory',path:'/sample-inventory',icon:Warehouse,description:'Separate sample stock and issues against orders.'},
      {key:'sample-issues',label:'Material Out - Sample',path:'/sample-issues',icon:PackageMinus},
      {key:'sample-order-issues',permissionKey:'sample-issues',label:'Sample Issue - Order',path:'/sample-order-issues',icon:PackageMinus},
    ],
  },
  {
    heading: 'Job Worked',
    items: [
      {key:'job-work-add',label:'Add Form',path:'/job-work/new',icon:FilePlus2,roles:['Admin','Store']},
      {key:'job-work-pending',label:'Pending Return',path:'/job-work/pending',icon:PackageOpen,roles:['Admin','Store']},
      {key:'job-work-master',label:'Master',path:'/job-work/all',icon:ClipboardList,roles:['Admin','Store']},
    ],
  },
  {
    heading: 'Task Management',
    items: [
      { key: 'task-add', label: 'Add Task', path: '/tasks/new', icon: FilePlus2 },
      { key: 'task-pending', label: 'Pending Task', path: '/tasks/pending', icon: ListChecks },
      { key: 'task-master', label: 'Master', path: '/tasks/all', icon: ClipboardList },
      { key: 'task-action-log', label: 'Action Log', path: '/tasks/log', icon: ScrollText },
    ],
  },
  {
    heading: 'Administration',
    items: [
      { key: 'settings', label: 'Settings', path: '/settings', icon: Settings, adminOnly: true },
      { key: 'users', label: 'Users', path: '/users', icon: UserCog, adminOnly: true, description: 'Sign-in accounts and roles.' },
    ],
  },
];
