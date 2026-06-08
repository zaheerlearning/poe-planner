export default function PendingScreen({ profile, onSignOut }) {
  const blocked = profile?.status === 'blocked';
  return (
    <div className="pending-wrap">
      <div className="pending-card">
        <div className="pending-icon" aria-hidden="true">{blocked ? '⦸' : '⏳'}</div>
        <h2>{blocked ? 'Account blocked' : 'Awaiting approval'}</h2>
        <p>
          {blocked
            ? 'Your account has been blocked. Please contact the administrator if you think this is a mistake.'
            : 'Your account was created successfully. An administrator needs to approve it before you can save and version plans. You can keep using the planner in the meantime — it works without an account.'}
        </p>
        <p className="pending-email">{profile?.email}</p>
        <button className="btn-primary" onClick={onSignOut}>Sign out</button>
      </div>
    </div>
  );
}
