import React from 'react';

type LoginViewProps = {
  initialUsername: string;
  submitting: boolean;
  notice?: string | null;
  error: string | null;
  onSubmit: (payload: { username: string; password: string }) => Promise<void>;
};

export default function LoginView({ initialUsername, submitting, notice, error, onSubmit }: LoginViewProps): JSX.Element {
  const [username, setUsername] = React.useState(initialUsername);
  const [password, setPassword] = React.useState('');

  React.useEffect(() => {
    setUsername(initialUsername);
  }, [initialUsername]);

  return (
    <main id="app" className="login-root" aria-labelledby="admin-login-title">
      <section className="login-stage" aria-hidden="true">
        <div className="login-orb login-orb--a" />
        <div className="login-orb login-orb--b" />
        <div className="login-orb login-orb--c" />
      </section>

      <section className="login-card card" role="region" aria-label="Admin sign in">
        <div className="login-card__header">
          <div className="login-head">
            <span className="login-head__icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" focusable="false">
                <path
                  d="M12 2a5 5 0 0 0-5 5v2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5zm-3 7V7a3 3 0 1 1 6 0v2H9z"
                  fill="currentColor"
                />
              </svg>
            </span>
          </div>
          <p className="login-kicker">Lox AudioServer Admin UI</p>
          <h1 id="admin-login-title" className="login-title">
            Admin Login
          </h1>
          <p className="login-subtitle">Login with your loxone miniserver admin credentials</p>
        </div>

        <form
          className={`login-form${submitting ? ' is-submitting' : ''}`}
          aria-busy={submitting}
          onSubmit={async (event) => {
            event.preventDefault();
            await onSubmit({ username, password });
          }}
        >
          <label className="login-field" htmlFor="admin-login-user">
            <span>Username</span>
            <input
              id="admin-login-user"
              type="text"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoComplete="username"
              disabled={submitting}
              autoFocus
              required
            />
          </label>

          <label className="login-field" htmlFor="admin-login-password">
            <span>Password</span>
            <input
              id="admin-login-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              disabled={submitting}
              required
            />
          </label>

          {notice ? <p className="login-notice">{notice}</p> : null}
          {error ? <p className="login-error">{error}</p> : null}

          <button type="submit" className="btn btn--primary login-submit" disabled={submitting}>
            <span>{submitting ? 'Signing in...' : 'Sign in'}</span>
            {!submitting ? <span aria-hidden="true">→</span> : null}
          </button>
        </form>
      </section>
    </main>
  );
}
