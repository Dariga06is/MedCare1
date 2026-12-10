import './MedicalCard.css';
import { useEffect, useState } from 'react';

export default function MedicalCard() {
  const token = localStorage.getItem('medcare_patient_token');
  const [records, setRecords] = useState(null);
  const [message, setMessage] = useState('');
  const [downloading, setDownloading] = useState(null);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    fetch('/api/medical-records', { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal })
      .then(async response => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || 'Медициналық карта ашылмады.');
        return result;
      })
      .then(setRecords)
      .catch(error => { if (!controller.signal.aborted) setMessage(error.message); });
    return () => controller.abort();
  }, [token]);

  async function download(id) {
    setMessage('');
    setDownloading(id);
    try {
      const res = await fetch(`/api/medical-records/${id}/pdf`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('PDF жүктеу мүмкін болмады.');
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = `medcare-${id}.pdf`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setDownloading(null);
    }
  }

  return (
    <main className="medical-card">
      <nav><a href="/index.html">Басты бет</a> · <a href="/appointments.html">Менің қабылдауларым</a></nav>
      <h1>Электрондық медициналық карта</h1>
      {!token && <p>Картаны көру үшін <a href="/welcome/#auth-card">пациент ретінде кіріңіз</a>.</p>}
      {token && !records && !message && <p>Медициналық карта жүктелуде…</p>}
      {message && <p role="alert">{message} <a href="/welcome/#auth-card">Кіру</a></p>}
      {records?.length === 0 && <p>Медициналық қорытындылар әлі жоқ.</p>}
      {records?.map(record => (
        <article className="mc-document" key={record.appointment_id}>
          <header className="mc-header">
            <div>
              <strong className="mc-logo">✚ MedCare</strong>
              <p>Электрондық медициналық жүйе</p>
            </div>
            <div className="mc-number">
              Құжат № {record.appointment_id}
            </div>
          </header>

          <h2 className="mc-title">
            МЕДИЦИНАЛЫҚ КАРТА
          </h2>
          <p className="mc-subtitle">
            Амбулаториялық қабылдау бойынша медициналық үзінді
          </p>

          <h3>01. Пациент туралы мәліметтер</h3>

          <table className="mc-table">
            <tbody>
              <tr>
                <th>Аты-жөні</th>
                <td>{record.appointment.patient.user.full_name}</td>
              </tr>
              <tr>
                <th>Туған күні</th>
                <td>{record.appointment.patient.birth_date || 'Көрсетілмеген'}</td>
              </tr>
              <tr>
                <th>Телефон</th>
                <td>{record.appointment.patient.phone || 'Көрсетілмеген'}</td>
              </tr>
              <tr>
                <th>Қала</th>
                <td>{record.appointment.patient.city || 'Көрсетілмеген'}</td>
              </tr>
            </tbody>
          </table>

          <h3>02. Медициналық ұйым және дәрігер</h3>

          <table className="mc-table">
            <tbody>
              <tr>
                <th>Медициналық ұйым</th>
                <td>{record.appointment.doctor.clinic?.name || 'Көрсетілмеген'}</td>
              </tr>
              <tr>
                <th>Мекенжайы</th>
                <td>{record.appointment.doctor.clinic?.address || 'Көрсетілмеген'}</td>
              </tr>
              <tr>
                <th>Дәрігер</th>
                <td>{record.appointment.doctor.user.full_name}</td>
              </tr>
              <tr>
                <th>Мамандығы</th>
                <td>{record.appointment.doctor.specialty}</td>
              </tr>
              <tr>
                <th>Қабылдау күні</th>
                <td>{record.appointment.appointment_date} · {record.appointment.appointment_time}</td>
              </tr>
            </tbody>
          </table>

          <h3>03. Медициналық қорытынды</h3>

          <table className="mc-table">
            <tbody>
              {[
                ['Пациенттің шағымдары', record.complaints],
                ['Тексеру нәтижелері', record.examination],
                ['Диагноз', record.diagnosis],
                ['АХЖ-10 коды', record.icd_code],
                ['Емдеу жоспары', record.treatment],
                ['Дәрігердің ұсыныстары', record.recommendations],
                ['Қайта қабылдау күні', record.follow_up_date],
                ['Қорытынды', record.conclusion]
              ].map(([label, value]) => (
                <tr key={label}>
                  <th>{label}</th>
                  <td>{value || 'Көрсетілмеген'}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <footer className="mc-footer">
            <strong>
              Емдеуші дәрігер: {record.appointment.doctor.user.full_name}
            </strong>
            <p>MedCare жүйесінде қалыптастырылған</p>
          </footer>

          <button
            className="primary-button mc-download"
            type="button"
            disabled={downloading === record.appointment_id}
            onClick={() => download(record.appointment_id)}>
            {downloading === record.appointment_id
              ? 'Жүктелуде...'
              : '↓ PDF үзіндісін жүктеу'}
          </button>
        </article>
      ))}
    </main>
  );
}
