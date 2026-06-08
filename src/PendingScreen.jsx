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
            : 'Your account was created and is waiting for administrator approval. You’ll have full access as soon as you’re approved — please check back shortly.'}
        </p>
        <p className="pending-email">{profile?.email}</p>
        <button className="btn-primary" onClick={onSignOut}>Sign out</button>
      </div>
    </div>
  );
}
