import styles from './IndicadorEnVivo.module.css';

const TEXTOS = {
  en_vivo: 'En vivo',
  conectando: 'Conectando…',
  reconectando: 'Reconectando…'
};

export default function IndicadorEnVivo({ estado }) {
  return (
    <span className={`${styles.indicador} ${styles[estado]}`} role="status" aria-live="polite">
      <span className={styles.punto} aria-hidden="true" />
      {TEXTOS[estado] ?? TEXTOS.conectando}
    </span>
  );
}
