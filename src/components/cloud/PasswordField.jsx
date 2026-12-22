import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { fieldCls } from '../finance/Modal.jsx'

// Campo de contraseña con botón para verla. `autoComplete`: current-password o new-password, para que
// el gestor de contraseñas lo reconozca.
export default function PasswordField({ label, value, onChange, autoComplete, ...props }) {
  const [show, setShow] = useState(false)
  return (
    <div className="space-y-1.5">
      <label className="block space-y-1.5">
        <span className="text-xs muted">{label}</span>
        <span className="relative block">
          <input type={show ? 'text' : 'password'} className={`${fieldCls} pr-10`} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} spellCheck={false} autoCapitalize="off" {...props} />
          <button type="button" className="absolute inset-y-0 right-0 flex w-10 items-center justify-center muted hover:text-stone-900 dark:hover:text-stone-100"
            onClick={() => setShow((s) => !s)} aria-label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-pressed={show}>
            {show ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </span>
      </label>
    </div>
  )
}
