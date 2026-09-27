// =====================================================================
//  Pix "copia e cola" (BR Code do Banco Central) + QR Code
// =====================================================================
(function () {
  const sem = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 .\-@]/g, '').trim();
  const campo = (id, v) => id + String(v.length).padStart(2, '0') + v;

  function crc16(txt) {
    let crc = 0xFFFF;
    for (let i = 0; i < txt.length; i++) {
      crc ^= txt.charCodeAt(i) << 8;
      for (let j = 0; j < 8; j++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
  }

  // deixa a chave no formato que o Pix aceita
  function chaveFormatada(tipo, chave) {
    const c = String(chave || '').trim();
    if (tipo === 'cpf' || tipo === 'cnpj') return c.replace(/\D/g, '');
    if (tipo === 'telefone') { let n = c.replace(/\D/g, ''); if (!n.startsWith('55')) n = '55' + n; return '+' + n; }
    if (tipo === 'email') return c.toLowerCase();
    return c;
  }

  function payload({ tipo, chave, nome, cidade, valor, txid, descricao }) {
    const conta = campo('00', 'br.gov.bcb.pix') + campo('01', chaveFormatada(tipo, chave)) +
      (descricao ? campo('02', sem(descricao).slice(0, 40)) : '');
    let p = campo('00', '01') + campo('26', conta) + campo('52', '0000') + campo('53', '986') +
      (valor ? campo('54', Number(valor).toFixed(2)) : '') + campo('58', 'BR') +
      campo('59', sem(nome).toUpperCase().slice(0, 25) || 'RECEBEDOR') +
      campo('60', sem(cidade).toUpperCase().slice(0, 15) || 'BRASIL') +
      campo('62', campo('05', (sem(txid).replace(/[^A-Za-z0-9]/g, '') || '***').slice(0, 25))) + '6304';
    return p + crc16(p);
  }

  function qrSvg(texto) {
    if (!window.qrcode) return '';
    const q = window.qrcode(0, 'M'); q.addData(texto); q.make();
    return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  }

  window.PIX = { payload, qrSvg, crc16 };
})();
