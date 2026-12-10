import 'reflect-metadata';
import { Body, Controller, Delete, Get, Inject, Module, Param, Post, Put, Query, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiProduces, ApiTags } from '@nestjs/swagger';
import PDFDocument from 'pdfkit';
import { fileURLToPath } from 'node:url';
import { identify, MedicalService, positiveId } from './medical.js';

const font = fileURLToPath(new URL('../assets/DejaVuSans.ttf', import.meta.url));

class MedicalController {
  constructor(service) { this.service = service; }

  availability(id, date) { return this.service.slots(positiveId(id), date); }

  async schedule(req) {
    const { doctorId } = await identify(req, ['doctor']);
    return this.service.slots(doctorId, undefined, true);
  }

  async addSlot(req, body) {
    const { doctorId } = await identify(req, ['doctor']);
    return this.service.addSlot(doctorId, body);
  }

  async deleteSlot(req, id) {
    const { doctorId } = await identify(req, ['doctor']);
    return this.service.deleteSlot(doctorId, positiveId(id));
  }

  async saveRecord(req, id, body) {
    const { doctorId } = await identify(req, ['doctor']);
    return this.service.saveRecord(doctorId, positiveId(id), body);
  }

  async records(req) {
    return this.service.records(await identify(req, ['patient', 'doctor']));
  }

  async pdf(req, id, res) {
    const [record] = await this.service.records(await identify(req, ['patient', 'doctor']), positiveId(id));
    const appointment = record.appointment;
    const document = new PDFDocument({ size: 'A4', margin: 38 });
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="medcare-${record.appointment_id}.pdf"`,
    });
    document.pipe(res);
    document.font(font).fillColor('#000000');

    const patient = appointment.patient;
    const doctor = appointment.doctor;
    const clinic = doctor.clinic;

    const left = 38;
    const right = document.page.width - 38;
    const width = right - left;
    const bottom = document.page.height - 52;

    document.page.margins.bottom = 38;

    const val = value =>
      String(value ?? '').trim() || 'Көрсетілмеген';

    function date(value) {
      const text = val(value);
      return /^\d{4}-\d{2}-\d{2}$/.test(text)
        ? text.split('-').reverse().join('.')
        : text;
    }

    let y = 38;

    function line(x1, y1, x2, y2) {
      document.moveTo(x1, y1)
        .lineTo(x2, y2)
        .lineWidth(0.6)
        .strokeColor('#000000')
        .stroke();
    }

    function write(text, x, top, w, size = 9, align = 'left') {
      document.fontSize(size).fillColor('#000000')
        .text(String(text), x, top, {
          width: w,
          align,
          lineGap: 1
        });
    }

    function measure(text, w, size = 9) {
      return document.fontSize(size).heightOfString(
        String(text), { width: w, lineGap: 1 }
      );
    }

    const org = 'Медициналық ұйым:\n' +
      val(clinic?.name) + '\nМекенжайы: ' +
      val(clinic?.address);

    const meta = 'Медициналық құжаттама\n' +
      'MedCare ақпараттық жүйесі\n' +
      'Құжат № ' + record.appointment_id;

    write(org, left, y, width * 0.55);
    write(meta, left + width * 0.58, y,
      width * 0.42, 9, 'right');

    y += Math.max(
      measure(org, width * 0.55),
      measure(meta, width * 0.42)
    ) + 20;

    write('МЕДИЦИНАЛЫҚ КАРТА',
      left, y, width, 16, 'center');

    y += 23;

    const subtitle =
      'Амбулаториялық медициналық көмек алған пациенттің медициналық картасынан үзінді';

    write(subtitle, left, y, width, 10, 'center');
    y += measure(subtitle, width, 10) + 14;

    const info = [
      ['Пациенттің аты-жөні', patient.user.full_name],
      ['Туған күні', date(patient.birth_date)],
      ['Телефон нөмірі', patient.phone],
      ['Тұрғылықты қаласы', patient.city],
      ['Қабылдау күні мен уақыты',
        date(appointment.appointment_date) +
        ' ' + appointment.appointment_time],
      ['Емдеуші дәрігер', doctor.user.full_name],
      ['Мамандығы', doctor.specialty]
    ];

    info.forEach(([label, value], index) => {
      const text = `${index + 1}. ${label}: ${val(value)}`;
      const h = Math.max(18, measure(text, width, 10) + 5);

      write(text, left, y, width, 10);
      line(left, y + h - 2, right, y + h - 2);
      y += h;
    });

    y += 12;

    write('8. Медициналық қорытынды',
      left, y, width, 11);

    y += 19;

    const rows = [
      ['Пациенттің шағымдары', record.complaints],
      ['Тексеру нәтижелері', record.examination],
      ['Диагноз', record.diagnosis],
      ['АХЖ-10 коды', record.icd_code],
      ['Емдеу жоспары', record.treatment],
      ['Дәрігердің ұсыныстары', record.recommendations],
      ['Қайта қабылдау күні', date(record.follow_up_date)],
      ['Қорытынды', record.conclusion]
    ];

    const col1 = 160;
    const col2 = width - col1;

    function tableHeader() {
      document.rect(left, y, width, 25)
        .lineWidth(0.7).stroke('#000000');

      line(left + col1, y, left + col1, y + 25);

      write('Көрсеткіштер',
        left + 5, y + 7, col1 - 10, 10, 'center');

      write('Медициналық мәліметтер',
        left + col1 + 5, y + 7,
        col2 - 10, 10, 'center');

      y += 25;
    }

    tableHeader();

    for (const [label, value] of rows) {
      let remaining = val(value);

      while (remaining.length) {
        if (bottom - y < 35) {
          document.addPage();
          y = 38;
          tableHeader();
        }

        const available = bottom - y - 10;
        let count = remaining.length;

        while (
          count > 1 &&
          measure(remaining.slice(0, count),
            col2 - 12, 9) > available
        ) {
          count = Math.floor(count * 0.8);
        }

        const part = remaining.slice(0, count);

        const height = Math.max(
          27,
          measure(label, col1 - 12, 9) + 10,
          measure(part, col2 - 12, 9) + 10
        );

        document.rect(left, y, width, height)
          .lineWidth(0.6).stroke('#000000');

        line(left + col1, y,
          left + col1, y + height);

        write(label, left + 6, y + 5, col1 - 12);
        write(part, left + col1 + 6,
          y + 5, col2 - 12);

        y += height;
        remaining = remaining.slice(count);

        if (remaining.length) {
          document.addPage();
          y = 38;
          tableHeader();
        }
      }
    }

    if (y + 65 > bottom) {
      document.addPage();
      y = 38;
    }

    y += 17;

    write('Емдеуші дәрігер: ' + doctor.user.full_name,
      left, y, width * 0.68, 10);

    write('Қолы: __________',
      left + width * 0.70, y, width * 0.30, 10);

    y += 22;

    write(
      'Құжаттың қалыптастырылған күні: ' +
      new Date().toLocaleDateString('kk-KZ', {
        timeZone: 'Asia/Almaty'
      }),
      left, y, width, 9
    );

    y += 22;

    line(left, y, right, y);

    write(
      'MedCare жүйесінде қалыптастырылған медициналық үзінді',
      left, y + 7, width, 8, 'center'
    );

    // MEDCARE_DEMO_STAMP
    if (y + 145 > document.page.height - 38) {
      document.addPage();
      y = 38;
    }

    const sx = document.page.width - 105;
    const sy = y + 88;

    document.save();
    document.translate(sx, sy);
    document.rotate(-8);
    document.opacity(0.85);

    document.circle(0, 0, 49)
      .lineWidth(2)
      .stroke('#174da0');

    document.circle(0, 0, 44)
      .lineWidth(0.7)
      .stroke('#174da0');

    document.font(font)
      .fillColor('#174da0');

    document.fontSize(12)
      .text('MEDCARE', -42, -30, {
        width: 84, align: 'center'
      });

    document.fontSize(15)
      .text('DEMO', -42, -10, {
        width: 84, align: 'center'
      });

    document.fontSize(9)
      .text('ОҚУ ЖОБАСЫ', -42, 10, {
        width: 84, align: 'center'
      });

    document.fontSize(7)
      .text('РЕСМИ МӨР ЕМЕС', -42, 24, {
        width: 84, align: 'center'
      });

    document.restore();

    document.end();
  }
}

Controller('api')(MedicalController);
ApiTags('Қабылдау және медициналық карта')(MedicalController);
Inject(MedicalService)(MedicalController, undefined, 0);
const controller = MedicalController.prototype;

function route(name, method, args, { secured = true, body, pdf = false } = {}) {
  const descriptor = Object.getOwnPropertyDescriptor(controller, name);
  Reflect.defineMetadata('design:paramtypes', args.map(() => Object), controller, name);
  args.forEach((decorator, index) => decorator(controller, name, index));
  method(controller, name, descriptor);
  if (secured) ApiBearerAuth()(controller, name, descriptor);
  if (body) ApiBody({ schema: {
    type: 'object', required: body, properties: Object.fromEntries(body.map(key => [key, { type: 'string' }])),
  } })(controller, name, descriptor);
  if (pdf) ApiProduces('application/pdf')(controller, name, descriptor);
}

route('availability', Get('doctors/:id/slots'), [Param('id'), Query('date')], { secured: false });
route('schedule', Get('doctor/schedule'), [Req()]);
route('addSlot', Post('doctor/schedule'), [Req(), Body()], { body: ['date', 'time'] });
route('deleteSlot', Delete('doctor/schedule/:id'), [Req(), Param('id')]);
route('saveRecord', Put('doctor/appointments/:id/record'), [Req(), Param('id'), Body()],
  { body: ['diagnosis', 'treatment', 'conclusion'] });
route('records', Get('medical-records'), [Req()]);
route('pdf', Get('medical-records/:id/pdf'), [Req(), Param('id'), Res()], { pdf: true });

export class AppModule {}
Module({ controllers: [MedicalController], providers: [MedicalService] })(AppModule);
