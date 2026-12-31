import { motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';

export const sevIcon = { urgent: <XCircle size={16} />, warn: <AlertTriangle size={16} />, info: <Info size={16} /> };
export const sevCls = { urgent: 'sev-urgent', warn: 'sev-warn', info: 'sev-info' };

export function Card({ title, sub, children, className = '', delay = 0 }) {
  return (
    <motion.section
      className={'card ' + className}
      initial={{ opacity: 0, y: 22 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay, ease: [0.2, 0.8, 0.25, 1] }}
    >
      {title && <h3 className="card-title">{title}{sub && <span className="card-sub">{sub}</span>}</h3>}
      {children}
    </motion.section>
  );
}

export function Pill({ children, tone = 'ok' }) {
  return <span className={'pill ' + tone}>{children}</span>;
}

export function Stat({ icon, value, label }) {
  return (
    <motion.div className="stat" initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.4 }}>
      <div className="stat-ic">{icon}</div>
      <div className="stat-v">{value}</div>
      <div className="stat-l">{label}</div>
    </motion.div>
  );
}

export function Skeleton({ w = '100%', h = 14 }) {
  return <div className="skel" style={{ width: w, height: h }} />;
}

export function Empty({ icon, title, text, action }) {
  return (
    <div className="empty">
      <div className="empty-ic">{icon}</div>
      <b>{title}</b>
      <p>{text}</p>
      {action}
    </div>
  );
}
