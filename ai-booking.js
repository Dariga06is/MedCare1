(() => {
    let booking = null;

    const token = () => {
        for (const key of [
            "patientToken",
            "medcare_patient_token",
            "token"
        ]) {
            const value = localStorage.getItem(key);
            if (value) return value;
        }

        const cookie = document.cookie.split(";")
            .map(x => x.trim())
            .find(x => x.startsWith("medcare_patient_token="));

        return cookie
            ? decodeURIComponent(cookie.split("=").slice(1).join("="))
            : null;
    };

    async function api(path, options = {}) {
        const response = await fetch(path, {
            ...options,
            headers: {
                "Content-Type": "application/json",
                ...(token() ? {
                    Authorization: `Bearer ${token()}`
                } : {}),
                ...(options.headers || {})
            }
        });

        const data = await response.json().catch(() => ({}));

        if (!response.ok || data.success === false) {
            throw new Error(
                data.message || data.error || "Сервер қатесі"
            );
        }

        return data;
    }

    function say(text) {
        const messages = getMessages();
        messages.push({
            sender: "bot",
            text,
            time: getTime()
        });
        saveMessages(messages);
        renderMessages();
    }

    async function startBooking() {
        try {

            const data = await api("/api/doctors");
            const doctors = data.doctors || [];

            if (!doctors.length) {
                say("Қазір тіркелген дәрігерлер жоқ.");
                return;
            }

            booking = { doctors, step: "doctor" };

            say(
                "Қай дәрігерге жазыласыз?\n\n" +
                doctors.map((d, i) =>
                    `${i + 1}. ${d.full_name} — ${d.specialty}`
                ).join("\n") +
                "\n\nДәрігердің нөмірін жазыңыз."
            );
        } catch (error) {
            say(error.message);
        }
    }

    async function handleBooking(text) {
        if (!booking) return false;

        if (booking.step === "doctor") {
            const index = Number(text) - 1;
            const doctor = booking.doctors[index];

            if (!doctor) {
                say("Тізімдегі дәрігер нөмірін таңдаңыз.");
                return true;
            }

            booking.doctor = doctor;
            booking.step = "date";
            say("Қай күнге жазыласыз? Мысалы: 2026-11-15");
            return true;
        }

        if (booking.step === "date") {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) {
                say("Күнді YYYY-MM-DD форматында жазыңыз.");
                return true;
            }

            const date = new Date(`${text}T00:00:00`);
            const today = new Date();
            today.setHours(0, 0, 0, 0);

            if (Number.isNaN(date.getTime()) ||
                date.toISOString().slice(0, 10) !== text ||
                date < today) {
                say("Дұрыс, болашақ күнді таңдаңыз.");
                return true;
            }

            booking.date = text;
            booking.step = "time";
            say("Қай уақытта? Мысалы: 14:30");
            return true;
        }

        if (booking.step === "time") {
            if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(text)) {
                say("Уақытты HH:MM форматында жазыңыз.");
                return true;
            }

            booking.time = text;
            booking.step = "confirm";

            say(
                `Жазылуды растаңыз:\n\n` +
                `Дәрігер: ${booking.doctor.full_name}\n` +
                `Күні: ${booking.date}\n` +
                `Уақыты: ${booking.time}\n\n` +
                `Растау үшін «Иә», бас тарту үшін «Жоқ» жазыңыз.`
            );
            return true;
        }

        if (booking.step === "confirm") {
            if (/^(жоқ|нет|no)$/i.test(text.trim())) {
                booking = null;
                say("Жазылу тоқтатылды.");
                return true;
            }

            if (!/^(иә|ия|да|yes)$/i.test(text.trim())) {
                say("«Иә» немесе «Жоқ» деп жауап беріңіз.");
                return true;
            }

            booking.step = "saving";

            try {
                const result = await api("/api/appointments", {
                    method: "POST",
                    body: JSON.stringify({
                        doctorId: booking.doctor.id,
                        appointmentDate: booking.date,
                        appointmentTime: booking.time
                    })
                });

                say(
                    `Жазылу сұрауы сақталды!\n` +
                    `Нөмірі: ${result.appointment?.id}\n` +
                    `Күні: ${booking.date}\n` +
                    `Уақыты: ${booking.time}\n` +
                    `Мәртебесі: растауды күтуде.`
                );

                booking = null;
            } catch (error) {
                booking.step = "confirm";
                say(
                    `Жазылу сақталмады: ${error.message}\n` +
                    `Басқа уақыт таңдауға болады.`
                );
            }

            return true;
        }

        return true;
    }

    window.medcareAIBooking = {
        startBooking,
        handleBooking,
        isActive: () => !!booking
    };
})();

