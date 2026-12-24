import ProfileFrame from '../ProfileFrame.jsx'

// Cabecera de un perfil, propio o ajeno: banner (o el degradado del tema) y, montado sobre él, el avatar con el marco de su nivel.
// photo, banner: direcciones data: o blob: ya comprobadas. tools: botones sobre el banner.
export default function Hero({ level, photo, banner, tools, children }) {
  return (
    <div className="card">
      <div className="relative">
        <div className="profile-banner">{banner && <img src={banner} alt="" draggable="false" className="absolute inset-0 h-full w-full object-cover" />}</div>
        {tools && <div className="absolute bottom-2 right-2">{tools}</div>}
      </div>
      <div className="px-5 pb-6">
        <div className="relative -mt-[4.5rem] mb-3 w-fit">
          <span aria-hidden="true" className="absolute inset-[6%] rounded-full bg-white dark:bg-ink-900" />
          <ProfileFrame level={level} photo={photo} size={136} showLevel />
        </div>
        {children}
      </div>
    </div>
  )
}
