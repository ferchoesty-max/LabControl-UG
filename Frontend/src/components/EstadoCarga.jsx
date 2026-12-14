import styles from './EstadoCarga.module.css';

// Muestra "cargando" o el error de una carga; devuelve null si no aplica.
export default function EstadoCarga({ cargando, error, texto = 'Cargando...' }) {
  if (cargando) return <p className={styles.cargando} role="status">{texto}</p>;
  if (error) return <p className={styles.error} role="alert">{error}</p>;
  return null;
}
