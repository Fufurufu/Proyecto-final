import React, { useEffect, useState, useRef } from "react";
import { api } from "../../api";
import "../../Styles/admin/DashboardAdmin.css";
import "../../Styles/admin/Reportes.css";
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';

function getLastMonths(n = 6) {
  const res = [];
  const now = new Date();
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    res.push({ key: `${d.getFullYear()}-${d.getMonth() + 1}`, label: d.toLocaleString('default', { month: 'short', year: 'numeric' }) });
  }
  return res;
}

export default function Reportes() {
  const [loading, setLoading] = useState(true);
  const [counts, setCounts] = useState({ reservas: 0, pendientes: 0, espacios_disponibles: 0, notificaciones: 0 });
  const [reservasPerMonth, setReservasPerMonth] = useState([]);
  const [topEspacios, setTopEspacios] = useState([]);

  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        const [rRes, eRes, nRes] = await Promise.all([
          api.get('/reservas/'),
          api.get('/espacios/'),
          api.get('/notificaciones/'),
        ]);

        const reservas = Array.isArray(rRes.data) ? rRes.data : [];
        const espacios = Array.isArray(eRes.data) ? eRes.data : [];
        const notifs = Array.isArray(nRes.data) ? nRes.data : [];

        const pendientes = reservas.filter(r => r.estado && r.estado.toLowerCase() === 'pendiente').length;
        const espaciosDisponibles = espacios.filter(s => s.estado && s.estado.toLowerCase() === 'disponible').length;

        setCounts({ reservas: reservas.length, pendientes, espacios_disponibles: espaciosDisponibles, notificaciones: notifs.length });

        // reservas por mes (últimos 6 meses)
        const months = getLastMonths(6);
        const monthMap = {};
        months.forEach(m => monthMap[m.key] = 0);
        reservas.forEach(rv => {
          if (!rv.fecha) return;
          const d = new Date(rv.fecha);
          const key = `${d.getFullYear()}-${d.getMonth() + 1}`;
          if (key in monthMap) monthMap[key] += 1;
        });
        setReservasPerMonth(months.map(m => ({ label: m.label, value: monthMap[m.key] || 0 })));

        // top espacios por reservas
        const spaceCount = {};
        reservas.forEach(rv => {
          const name = rv.espacio_details ? rv.espacio_details.nombre : (rv.espacio && rv.espacio.nombre) || 'Desconocido';
          spaceCount[name] = (spaceCount[name] || 0) + 1;
        });
        const top = Object.entries(spaceCount).sort((a,b) => b[1]-a[1]).slice(0,5).map(([name,count]) => ({ name, count }));
        setTopEspacios(top);

      } catch (err) {
        console.error('Error cargando reportes', err);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  const printRef = useRef(null);

  const generateExcel = () => {
    try {
      const wb = XLSX.utils.book_new();

      // Summary sheet
      const summary = [
        { Campo: 'Reservas (total)', Valor: counts.reservas },
        { Campo: 'Pendientes', Valor: counts.pendientes },
        { Campo: 'Espacios disponibles', Valor: counts.espacios_disponibles },
        { Campo: 'Notificaciones', Valor: counts.notificaciones },
      ];
      const ws1 = XLSX.utils.json_to_sheet(summary);
      XLSX.utils.book_append_sheet(wb, ws1, 'Resumen');

      // Reservas por mes
      const meses = reservasPerMonth.map(m => ({ Mes: m.label, Reservas: m.value }));
      const ws2 = XLSX.utils.json_to_sheet(meses);
      XLSX.utils.book_append_sheet(wb, ws2, 'ReservasPorMes');

      // Top espacios
      const top = topEspacios.map(t => ({ Espacio: t.name, Reservas: t.count }));
      const ws3 = XLSX.utils.json_to_sheet(top);
      XLSX.utils.book_append_sheet(wb, ws3, 'TopEspacios');

      XLSX.writeFile(wb, 'reportes_reservas.xlsx');
    } catch (err) {
      console.error('Error generando Excel', err);
    }
  };

  const generatePDF = async () => {
    try {
      const element = printRef.current;
      if (!element) return;

      // Render a clean, printable snapshot
      const canvas = await html2canvas(element, { scale: 2 });
      const imgData = canvas.toDataURL('image/png');

      const pdf = new jsPDF('p', 'mm', 'a4');
      const imgProps = pdf.getImageProperties(imgData);
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (imgProps.height * pdfWidth) / imgProps.width;
      pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
      pdf.save('reportes_reservas.pdf');
    } catch (err) {
      console.error('Error generando PDF', err);
    }
  };

  const maxMonth = reservasPerMonth.reduce((m, v) => Math.max(m, v.value), 0) || 1;
  const maxSpace = topEspacios.reduce((m, s) => Math.max(m, s.count), 0) || 1;

  return (
    <div className="admin-section-container">
      <h1 className="page-title">Reportes y Estadísticas</h1>

      <div className="report-buttons">
        <button className="btn btn-pdf" onClick={generatePDF}>Reporte en PDF</button>
        <button className="btn btn-excel" onClick={generateExcel}>Reporte en Excel</button>
      </div>

      {/* Hidden printable area used for PDF capture */}
      <div style={{position: 'absolute', left: -9999, top: 0}} aria-hidden>
        <div ref={printRef} className="printable-report" style={{width: 800, padding:20, background:'#fff', color:'#111'}}>
          <h2 style={{color:'#c00000', marginBottom:8}}>Reporte de Reservas</h2>
          <table style={{width:'100%', borderCollapse:'collapse', marginBottom:12}}>
            <tbody>
              <tr><td style={{fontWeight:700,padding:6}}>Reservas (total)</td><td style={{padding:6}}>{counts.reservas}</td></tr>
              <tr><td style={{fontWeight:700,padding:6}}>Pendientes</td><td style={{padding:6}}>{counts.pendientes}</td></tr>
              <tr><td style={{fontWeight:700,padding:6}}>Espacios disponibles</td><td style={{padding:6}}>{counts.espacios_disponibles}</td></tr>
              <tr><td style={{fontWeight:700,padding:6}}>Notificaciones</td><td style={{padding:6}}>{counts.notificaciones}</td></tr>
            </tbody>
          </table>

          <h3 style={{marginTop:10}}>Reservas - Últimos 6 meses</h3>
          <table style={{width:'100%', borderCollapse:'collapse', marginBottom:12}}>
            <thead>
              <tr><th style={{textAlign:'left',borderBottom:'1px solid #ddd',padding:6}}>Mes</th><th style={{textAlign:'right',borderBottom:'1px solid #ddd',padding:6}}>Reservas</th></tr>
            </thead>
            <tbody>
              {reservasPerMonth.map((m,idx)=> (
                <tr key={idx}><td style={{padding:6}}>{m.label}</td><td style={{padding:6,textAlign:'right'}}>{m.value}</td></tr>
              ))}
            </tbody>
          </table>

          <h3>Top espacios por reservas</h3>
          <table style={{width:'100%', borderCollapse:'collapse'}}>
            <thead>
              <tr><th style={{textAlign:'left',borderBottom:'1px solid #ddd',padding:6}}>Espacio</th><th style={{textAlign:'right',borderBottom:'1px solid #ddd',padding:6}}>Reservas</th></tr>
            </thead>
            <tbody>
              {topEspacios.map((s,idx)=> (
                <tr key={idx}><td style={{padding:6}}>{s.name}</td><td style={{padding:6,textAlign:'right'}}>{s.count}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="reports-grid">
        <div className="stat-card">
          <div className="stat-title">Mis Reservas (total)</div>
          <div className="stat-value">{loading ? '...' : counts.reservas}</div>
          <div className="stat-sub">Pendientes: {loading ? '...' : counts.pendientes}</div>
        </div>

        <div className="stat-card">
          <div className="stat-title">Espacios disponibles</div>
          <div className="stat-value">{loading ? '...' : counts.espacios_disponibles}</div>
          <div className="stat-sub">Total espacios</div>
        </div>

        <div className="stat-card">
          <div className="stat-title">Notificaciones</div>
          <div className="stat-value">{loading ? '...' : counts.notificaciones}</div>
          <div className="stat-sub">Últimas alertas del sistema</div>
        </div>

        <div className="chart-card">
          <div className="chart-header">Reservas - Últimos 6 meses</div>
          <div className="chart-area">
            <svg viewBox={`0 0 600 160`} preserveAspectRatio="none" className="line-chart">
              {/* draw grid lines */}
              {[0,1,2,3,4].map(i => (
                <line key={i} x1={0} y1={32 + i*26} x2={600} y2={32 + i*26} stroke="#eee" strokeWidth={1} />
              ))}
              {reservasPerMonth.map((m, idx) => {
                const x = 40 + (idx * (520 / Math.max(1, reservasPerMonth.length - 1)));
                const h = (m.value / maxMonth) * 80;
                const y = 120 - h;
                return (
                  <g key={idx}>
                    <rect x={x-12} y={y} width={24} height={h} fill="#c00000" rx={6} />
                    <text x={x} y={140} fontSize={11} textAnchor="middle" fill="#444">{m.label.split(' ')[0]}</text>
                    <text x={x} y={y-6} fontSize={11} textAnchor="middle" fill="#222">{m.value}</text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        <div className="bar-card">
          <div className="chart-header">Top espacios por reservas</div>
          <div className="bar-list">
            {topEspacios.length === 0 && <div className="muted">Sin datos</div>}
            {topEspacios.map((s, idx) => (
              <div className="bar-row" key={idx}>
                <div className="bar-label">{s.name}</div>
                <div className="bar-track"><div className="bar-fill" style={{width: `${(s.count/maxSpace)*100}%`}}></div></div>
                <div className="bar-count">{s.count}</div>
              </div>
            ))}
          </div>
        </div>

      </div>
    </div>
  );
}
