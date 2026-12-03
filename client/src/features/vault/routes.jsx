/**
 * OWNER: Hemel Uddin Chowdhury (22299367)
 * FEATURE: ⑤ Document Vault with OCR Verification (FR-DV-01..06)
 * STATUS: Placeholder routes only — reserved for the feature owner to build.
 *         The sidebar already links here (common/layouts/AppShell.jsx), so
 *         replacing the <Placeholder> elements with real screens is all that's needed.
 */
import { Placeholder } from '../../common/pages/Misc.jsx';

const OWNER = 'Hemel Uddin Chowdhury (22299367)';

export default {
  student: [
    { path: 'vault', element: <Placeholder titleKey="nav.documentVault" owner={OWNER} /> },
  ],
  admin: [
    { path: 'documents', element: <Placeholder titleKey="nav.documentVerification" owner={OWNER} /> },
  ],
};
