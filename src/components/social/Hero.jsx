import ProfileFrame from '../ProfileFrame.jsx'

// Cabecera de un perfil, propio o ajeno: banner (o el degradado del tema) y, montado sobre él, el avatar con el marco de su nivel.
// photo, banner: direcciones data: o blob: ya comprobadas. tools: botones sobre el banner. stage: ref de useOnStage (lib/stage.js), para saber
// si las imágenes se están viendo.
export default function Hero({ stage, level, photo, banner, tools, children }) {
  return (
    <div className="card">
      <div ref={stage}>
        <div className="relative">
          <div className="profile-banner">{banner && <img src={banner} alt="" decoding="async" draggable="false" className="absolute inset-0 h-full w-full object-cover" />}</div>
          {tools && <div className="absolute bottom-2 right-2">{tools}</div>}
        </div>
        <div className="relative mx-5 -mt-[4.5rem] mb-3 w-fit">
          <span aria-hidden="true" className="absolute inset-[10%] rounded-full bg-white dark:bg-ink-900" />
          <ProfileFrame level={level} photo={photo} size={136} showLevel alive />
        </div>
      </div>
      <div className="px-5 pb-6">
        {children}
      </div>
    </div>
  )
}
