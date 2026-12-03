import logo from '../assets/logo.png'

export default function PageLoader() {
  return (
    <div className="page-loader" role="status" aria-label="Carregando">
      <img src={logo} alt="" className="loader-logo" width={56} height={56} />
      <span className="loader-bar">
        <i />
      </span>
    </div>
  )
}
