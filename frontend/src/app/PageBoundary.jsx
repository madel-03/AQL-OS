import { Component } from 'react';

// The parent is keyed by page, so navigation also clears a page failure.
export class PageBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const ar = this.props.lang === 'ar';
    return (
      <section role="alert" className="workspace-error">
        <p>{ar ? 'تعذّر عرض هذه الصفحة. تقدر تنتقل إلى قسم آخر من الفهرس.' : 'Could not display this page. You can still open another section.'}</p>
        <button type="button" onClick={() => window.location.reload()}>
          {ar ? 'إعادة تحميل الموقع' : 'Reload site'}
        </button>
      </section>
    );
  }
}
