import { Component } from 'react';

// Show useful errors instead of leaving the entire screen blank when a component crashes.
export default class ErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error, info) { console.error('React render error:', error, info); }
  render() {
    if (!this.state.error) return this.props.children;
    return <div className="app-error"><h1>Something needs a little fixing.</h1><p>React stopped rendering this page. Please copy the error below:</p><pre>{this.state.error.message}</pre><button className="button button-primary" onClick={() => window.location.reload()}>Try again</button></div>;
  }
}
