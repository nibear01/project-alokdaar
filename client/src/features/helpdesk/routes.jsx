/**
 * OWNER: Hemel Uddin Chowdhury (22299367)
 * FEATURE: ⑥ AI Assistant & Help Desk (FR-AI-01..05)
 * PURPOSE: Route module for this feature — mounted by src/app/router.jsx.
 *          Registers the feature's translations (namespace `helpdesk`).
 *          The notification centre moved to features/notifications/ (handoff §3).
 */
import { registerLocales } from '../../common/i18n/index.js';
import en from './locales/en.json';
import bn from './locales/bn.json';
import Assistant from './Assistant.jsx';
import TicketThread from './TicketThread.jsx';
import HelpdeskInbox from './admin/HelpdeskInbox.jsx';
import KnowledgeAdmin from './admin/KnowledgeAdmin.jsx';

registerLocales('helpdesk', en, bn);

export default {
  student: [
    { path: 'assistant', element: <Assistant /> },                          // H2-1, H2-2, H2-3
    { path: 'assistant/tickets/:id', element: <TicketThread /> },           // H2-4
  ],
  admin: [
    { path: 'helpdesk', element: <HelpdeskInbox /> },                       // H2-5
    { path: 'helpdesk/:id', element: <TicketThread admin /> },              // H2-6
    { path: 'knowledge', element: <KnowledgeAdmin /> },                     // assistant help articles
  ],
};
