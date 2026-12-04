/**
 * OWNER: Hemel Uddin Chowdhury (22299367)
 * FEATURE: ⑥ AI Assistant & Help Desk (FR-AI-01..05) + Notification Center (FR-M2-03)
 * STATUS: Placeholder routes only — reserved for the feature owner to build.
 */
import { Placeholder } from '../../common/pages/Misc.jsx';

const OWNER = 'Hemel Uddin Chowdhury (22299367)';

export default {
  student: [
    { path: 'notifications', element: <Placeholder titleKey="nav.notifications" owner={OWNER} /> },
    { path: 'assistant', element: <Placeholder titleKey="nav.aiAssistant" owner={OWNER} /> },
  ],
  admin: [
    { path: 'helpdesk', element: <Placeholder titleKey="nav.helpDesk" owner={OWNER} /> },
  ],
};
