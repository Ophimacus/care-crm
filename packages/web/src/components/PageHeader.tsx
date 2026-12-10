import type { ReactNode } from 'react';

interface Props {
  title: ReactNode;
  /** Quiet supporting context (counts, billing month) shown beside the actions. */
  meta?: ReactNode;
  /** Header actions (filters, create buttons). */
  children?: ReactNode;
}

/** Consistent page heading for every workspace panel: title, context, actions. */
export function PageHeader({ title, meta, children }: Props) {
  return (
    <div className="panel-head">
      <h2>{title}</h2>
      {meta || children ? (
        <div className="page-head-actions">
          {meta}
          {children}
        </div>
      ) : null}
    </div>
  );
}
