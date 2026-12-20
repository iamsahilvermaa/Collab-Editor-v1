import { lazy, Suspense } from 'react';

const Editor = lazy(() => import('./Editor.jsx'));

// The dashboard can paint without the rich editor, collaboration or formatting dependencies.
export default function OnDemandEditor(props) {
  return <Suspense fallback={<div className="workspace-page" role="status">Opening document…</div>}>
    <Editor {...props} />
  </Suspense>;
}
