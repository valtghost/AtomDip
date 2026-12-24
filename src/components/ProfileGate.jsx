import AuthForm from './cloud/AuthForm.jsx'
import { primaryBtn } from './cloud/status.js'

// El Perfil pide cuenta: esto es lo que se ve en su lugar. access: ver profileAccess (lib/cloud/auth.js). Lo ganado aquí no se borra ni se
// cambia; sale entero al entrar.
export default function ProfileGate({ access, cloud, profile, moneyIn }) {
  return (
    <section className="mx-auto max-w-md space-y-5">
      <h1 className="page-title">Perfil</h1>
      {access === 'loading' ? <p role="status" className="text-sm muted">Abriendo tu sesión…</p> : access === 'choice' ? (
        <div className="card space-y-3 px-4 py-4">
          <p className="text-sm">Los datos de este navegador son de otra cuenta. Elige qué hacer con ellos para abrir tu perfil.</p>
          <button type="button" className={primaryBtn} onClick={cloud.reopenChoice}>Elegir qué datos usar</button>
        </div>
      ) : (
        <>
          <div className="space-y-1.5 text-sm">
            <p>Tu perfil necesita una cuenta. {profile.level.xp > 0 ? `Vas en el nivel ${profile.level.level}: tu avance, tus insignias y tu foto siguen aquí y aparecerán al entrar.` : 'Con ella tendrás tu nivel, tus insignias y tus socios.'}</p>
            <p className="muted">Lo que registraste en este navegador no se borra: la primera vez que entres eliges si lo subes a tu cuenta. El resto de la app funciona igual sin cuenta.</p>
          </div>
          <div className="card px-4 py-4">
            <AuthForm cloud={cloud} moneyIn={moneyIn} name={profile.name} onName={profile.saveName} start={cloud.known ? 'signin' : 'signup'} />
          </div>
        </>
      )}
    </section>
  )
}
