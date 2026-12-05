// Marca Plan.ia — imagens separadas da arte enviada (public/brand/).
// A variante certa aparece conforme o tema (CSS em globals.css troca
// .img-light/.img-dark com [data-theme]). Nada aqui usa a imagem original
// inteira com os 4 quadrantes.
export function BrandMark({ size = 30 }: { size?: number }) {
  return <span className="brand-mark" style={{ height: size }}>
    <img className="img-light" src="/brand/icone-claro.png" alt="Plan.ia" style={{ height: size }} />
    <img className="img-dark" src="/brand/icone-escuro.png" alt="" aria-hidden="true" style={{ height: size }} />
  </span>;
}

// Ícone + nome, usado no topo da sidebar.
export function BrandSidebar() {
  return <div className="brand"><BrandMark size={30} /><span className="brand-word">Plan<span>.ia</span></span></div>;
}

// Logo completo (ícone + nome), usado nas telas de login e de criar empresa.
export function BrandLockup() {
  return <div className="brand-lockup">
    <img className="img-light" src="/brand/logo-claro.png" alt="Plan.ia" />
    <img className="img-dark" src="/brand/logo-escuro.png" alt="" aria-hidden="true" />
  </div>;
}
