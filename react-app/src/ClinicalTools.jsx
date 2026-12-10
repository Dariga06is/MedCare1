import { createPortal } from 'react-dom';
import { useEffect, useState } from 'react';
import './ClinicalTools.css';

export function Schedule({ request }) {
  const [schedule, setSchedule] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    request('/api/doctor/schedule', { signal: controller.signal })
      .then(setSchedule)
      .catch(error => { if (!controller.signal.aborted) setMessage(error.message); });
    return () => controller.abort();
  }, [request]);

  async function update(path, options) {
    setBusy(true);
    setMessage('');
    try {
      await request(path, options);
      setSchedule(await request('/api/doctor/schedule'));
      setMessage('Кесте жаңартылды.');
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  function add(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    update('/api/doctor/schedule', { method: 'POST', body: JSON.stringify(Object.fromEntries(fields)) });
  }

  return (
    <section className="clinical-tools">
      <h1>Менің кестем</h1>
      <form onSubmit={add} className="clinical-tools__form">
        <label>Күні<input type="date" name="date" required /></label>
        <label>Уақыты (Астана)<input type="time" name="time" required /></label>
        <button disabled={busy}>Слот қосу</button>
      </form>
      {message && <p role="status">{message}</p>}
      {!schedule && !message && <p>Кесте жүктелуде…</p>}
      {schedule?.slots.length === 0 && <p>Кестеде слоттар жоқ.</p>}
      <ul>
        {schedule?.slots.map(slot => (
          <li key={slot.id}>
            <span>{slot.date} · {slot.time} · {slot.booked ? 'Брондалған' : slot.past ? 'Өткен' : 'Бос'}</span>
            <button type="button" disabled={slot.booked || busy}
              onClick={() => update('/api/doctor/schedule/' + slot.id, { method: 'DELETE' })}>
              Жою
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function RecordEditor({ appointmentId, request }) {
  const [open, setOpen] = useState(false);
  const [record, setRecord] = useState(undefined);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (!open) return;

    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function handleKey(event) {
      if (event.key === 'Escape' && !saving) {
        setOpen(false);
        setRecord(undefined);
      }
    }

    window.addEventListener('keydown', handleKey);

    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', handleKey);
    };
  }, [open, saving]);

  function close() {
    if (saving) return;
    setOpen(false);
    setRecord(undefined);
    setMessage('');
  }

  async function edit() {
    setRecord(undefined);
    setOpen(true);
    setMessage('');
    setSuccess(false);

    try {
      const rows = await request('/api/medical-records');
      setRecord(
        rows.find(row =>
          row.appointment_id === appointmentId
        ) ?? null
      );
    } catch (error) {
      setMessage(error.message);
    }
  }

  async function save(event) {
    event.preventDefault();

    const fields = new FormData(event.currentTarget);

    setSaving(true);
    setSuccess(false);
    setMessage('');

    try {
      await request(
        `/api/doctor/appointments/${appointmentId}/record`,
        {
          method: 'PUT',
          body: JSON.stringify(Object.fromEntries(fields))
        }
      );

      setSuccess(true);
      setMessage('Медициналық карта сәтті сақталды.');
    } catch (error) {
      setMessage(error.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button
        className="mc-open-button"
        type="button"
        onClick={edit}>
        Медициналық карта
      </button>

      {open && createPortal(
        <div className="mc-editor-overlay">
          <section
            className="mc-editor"
            role="dialog"
            aria-modal="true"
            aria-labelledby="mc-editor-title">

            <header className="mc-editor-header">
              <div className="mc-editor-heading">
                <div className="mc-editor-icon">+</div>
                <div>
                  <h2 id="mc-editor-title">
                    Медициналық карта
                  </h2>
                  <p>Қабылдау нәтижесін тіркеу</p>
                </div>
              </div>

              <button
                className="mc-editor-close"
                type="button"
                aria-label="Жабу"
                disabled={saving}
                onClick={close}>
                ×
              </button>
            </header>

            <div className="mc-editor-body">

              <div className="mc-editor-info">
                <div>
                  <span>Қабылдау нөмірі</span>
                  <strong>№ {appointmentId}</strong>
                </div>
                <div>
                  <span>Құжат түрі</span>
                  <strong>Медициналық қорытынды</strong>
                </div>
              </div>

              {record === undefined && !message &&
                <p>Медициналық карта жүктелуде...</p>
              }

              {record !== undefined && (
                <form
                  id="mc-record-form"
                  className="mc-editor-form"
                  onSubmit={save}>

                  <div className="mc-editor-section">
                    <span>01</span>
                    Пациентті тексеру
                  </div>

                  <div className="mc-editor-grid">
                    <label>
                      Пациенттің шағымдары
                      <textarea
                        name="complaints"
                        defaultValue={record?.complaints}
                        placeholder="Пациенттің шағымдарын енгізіңіз..."
                        maxLength={5000}
                        rows={4}
                      />
                    </label>

                    <label>
                      Тексеру нәтижелері
                      <textarea
                        name="examination"
                        defaultValue={record?.examination}
                        placeholder="Тексеру нәтижелерін сипаттаңыз..."
                        maxLength={5000}
                        rows={4}
                      />
                    </label>
                  </div>

                  <div className="mc-editor-section">
                    <span>02</span>
                    Диагноз
                  </div>

                  <div className="mc-editor-grid">
                    <label>
                      Диагноз *
                      <textarea
                        name="diagnosis"
                        defaultValue={record?.diagnosis}
                        placeholder="Негізгі диагноз"
                        required
                        maxLength={5000}
                        rows={3}
                      />
                    </label>

                    <label>
                      АХЖ-10 (МКБ-10) коды
                      <input
                        name="icd_code"
                        defaultValue={record?.icd_code}
                        placeholder="Мысалы: K04.0"
                        maxLength={30}
                      />
                      <small>
                        Аурулардың халықаралық жіктемесі
                      </small>
                    </label>
                  </div>

                  <div className="mc-editor-section">
                    <span>03</span>
                    Емдеу және ұсыныстар
                  </div>

                  <label>
                    Емдеу жоспары *
                    <textarea
                      name="treatment"
                      defaultValue={record?.treatment}
                      placeholder="Емдеу жоспарын толық сипаттаңыз..."
                      required
                      maxLength={5000}
                      rows={4}
                    />
                  </label>

                  <div className="mc-editor-grid">
                    <label>
                      Дәрігердің ұсыныстары
                      <textarea
                        name="recommendations"
                        defaultValue={record?.recommendations}
                        placeholder="Пациентке арналған ұсыныстар..."
                        maxLength={5000}
                        rows={3}
                      />
                    </label>

                    <label>
                      Қайта қабылдау күні
                      <input
                        type="date"
                        name="follow_up_date"
                        defaultValue={record?.follow_up_date}
                      />
                    </label>
                  </div>

                  <div className="mc-editor-section">
                    <span>04</span>
                    Медициналық қорытынды
                  </div>

                  <label>
                    Қорытынды *
                    <textarea
                      name="conclusion"
                      defaultValue={record?.conclusion}
                      placeholder="Қабылдау бойынша қорытынды..."
                      required
                      maxLength={5000}
                      rows={4}
                    />
                  </label>

                  <p className="mc-editor-required">
                    * Міндетті түрде толтырылатын өрістер
                  </p>

                </form>
              )}

              {message && (
                <div
                  role="status"
                  className={
                    success
                      ? 'mc-editor-message success'
                      : 'mc-editor-message error'
                  }>
                  {message}
                </div>
              )}
            </div>

            <footer className="mc-editor-footer">
              <span>MedCare медициналық жүйесі</span>

              <button
                type="button"
                className="mc-cancel-button"
                disabled={saving}
                onClick={close}>
                Жабу
              </button>

              <button
                type="submit"
                form="mc-record-form"
                className="mc-save-button"
                disabled={saving || record === undefined}>
                {saving ? 'Сақталуда...' : 'Картаны сақтау'}
              </button>
            </footer>
          </section>
        </div>,
        document.body
      )}
    </>
  );
}