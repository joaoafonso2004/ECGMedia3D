/* Ícones de linha do menu do painel, por nome (os nomes vêm de src/lib/menuPainel.js) */

function Svg({ children }) {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

const ICONES = {
  grelha:   <><path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z" /></>,
  visto:    <><path d="M9 12l2 2 4-4" /><circle cx="12" cy="12" r="9" /></>,
  enviar:   <><path d="M12 16V4M7 9l5-5 5 5" /><path d="M5 20h14" /></>,
  livro:    <><path d="M12 6.25v13M12 6.25C10.8 5.5 9.25 5 7.5 5S4.2 5.5 3 6.25v13C4.2 18.5 5.75 18 7.5 18s3.3.5 4.5 1.25M12 6.25C13.2 5.5 14.75 5 16.5 5s3.3.5 4.5 1.25v13C19.8 18.5 18.25 18 16.5 18s-3.3.5-4.5 1.25" /></>,
  chapeu:   <><path d="M22 10L12 5 2 10l10 5 10-5z" /><path d="M6 12v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5" /></>,
  pasta:    <><path d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" /></>,
  pessoas:  <><circle cx="9" cy="8" r="3" /><path d="M3 20a6 6 0 0112 0" /><path d="M16 5.5a3 3 0 010 5.5M18 20a6 6 0 00-2.5-4.9" /></>,
  pessoa:   <><circle cx="12" cy="8" r="3.5" /><path d="M4.5 20.25a7.5 7.5 0 0115 0" /></>,
  cubo:     <><path d="M12 3 4 7.5v9L12 21l8-4.5v-9L12 3Z" /><path d="m4 7.5 8 4.5 8-4.5M12 12v9" /></>,
  video:    <><rect x="2.5" y="6" width="13" height="12" rx="2" /><path d="M15.5 10.5 21 7.5v9l-5.5-3" /></>,
  claquete: <><rect x="3" y="9" width="18" height="11" rx="2" /><path d="M3 9l2.5-5h15L18 9M8.5 4 7 9M14 4l-1.5 5" /></>,
  edificio: <><path d="M3.75 21h16.5M5 21V4h10v17M15 9h4v12" /><path d="M8 8h1M11 8h1M8 12h1M11 12h1M8 16h1M11 16h1" /></>,
  texto:    <><path d="M4 7V5h16v2M12 5v14M9 19h6" /></>,
  sino:     <><path d="M6 8a6 6 0 1112 0c0 7 3 8 3 8H3s3-1 3-8" /><path d="M10.3 20a2 2 0 003.4 0" /></>,
  camadas:  <><path d="M12 3 2 8l10 5 10-5-10-5z" /><path d="m2 13 10 5 10-5" /><path d="m2 17.5 10 5 10-5" /></>,
};

export default function IconeMenu({ nome }) {
  return <Svg>{ICONES[nome] ?? ICONES.grelha}</Svg>;
}
