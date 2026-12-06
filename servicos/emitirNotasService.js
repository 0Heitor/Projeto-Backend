import tls from 'node:tls';
import fs from 'node:fs';
import https from 'node:https';
import zlib from 'node:zlib';
import forge from 'node-forge';
import { SignedXml } from 'xml-crypto';

const ENDPOINTS = {
    homologacao: {
        hostname: 'sefin.producaorestrita.nfse.gov.br',
        path: '/SefinNacional/nfse',
        tpAmb: '2',
    },
    producao: {
        hostname: 'sefin.nfse.gov.br',
        path: '/SefinNacional/nfse',
        tpAmb: '1',
    },
};

function montarListaCa() {
    const lista = [...tls.rootCertificates];

    // Inclui os certificados raiz/intermediários confiáveis do SO (Node 22.12+ / 24+)
    //if (typeof tls.getSystemCertificates === 'function') {
    //    lista.push(...tls.getSystemCertificates());
    //}

    // Opcional: se algum ambiente exigir um bundle extra, passa só por variável de ambiente
    if (process.env.CA_EXTRA_PATH) {
        lista.push(fs.readFileSync(process.env.CA_EXTRA_PATH));
    }

    return lista;
}

// Escapa caracteres especiais para não quebrar o XML 1.0 (UTF-8)
function escaparXml(valor = '') {
    return String(valor)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

// Formata data/hora atual no fuso de São Paulo (-03:00) de forma dinâmica
function obterDataHoraSaoPaulo(dataRef = new Date()) {
    const formatter = new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'America/Sao_Paulo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
    });

    // sv-SE gera "YYYY-MM-DD HH:mm:ss"
    const localStr = formatter.format(dataRef).replace(' ', 'T');
    return {
        dhEmi: `${localStr}-03:00`,
        dCompet: localStr.slice(0, 10),
    };
}

// Monta o Id da DPS com 45 caracteres conforme o layout nacional:
// "DPS" (3) + cLocEmi (7) + tpInsc (1) + inscricao (14) + serie (5) + nDPS (15)
function gerarIdDps({ cLocEmi, documentoPrestador, serie, nDps }) {
    const docLimpo = String(documentoPrestador).replace(/\D/g, '');
    const tpInsc = docLimpo.length === 14 ? '2' : '1'; // 1 = CPF, 2 = CNPJ
    const inscricao14 = docLimpo.padStart(14, '0');
    const serie5 = String(serie ?? '1').replace(/\D/g, '').padStart(5, '0').slice(-5);
    const nDps15 = String(nDps).replace(/\D/g, '').padStart(15, '0').slice(-15);

    return `DPS${String(cLocEmi).padStart(7, '0')}${tpInsc}${inscricao14}${serie5}${nDps15}`;
}

// 1. Extrair chave privada e certificado do arquivo .pfx (Certificado A1)
export function carregarCertificadoA1(caminhoPfx, senha) {
    const pfxBuffer = fs.readFileSync(caminhoPfx);
    const pfxAsn1 = forge.asn1.fromDer(pfxBuffer.toString('binary'));
    const pfx = forge.pkcs12.pkcs12FromAsn1(pfxAsn1, senha);

    const keyBags = pfx.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag });
    const certBags = pfx.getBags({ bagType: forge.pki.oids.certBag });

    const privateKeyObj = keyBags[forge.pki.oids.pkcs8ShroudedKeyBag]?.[0]?.key;
    const certObj = certBags[forge.pki.oids.certBag]?.[0]?.cert;

    if (!privateKeyObj || !certObj) {
        throw new Error('Não foi possível extrair chave privada ou certificado do arquivo .pfx.');
    }

    return {
        privateKeyPem: forge.pki.privateKeyToPem(privateKeyObj),
        certificatePem: forge.pki.certificateToPem(certObj),
        pfxBuffer,
    };
}

// 2. Montar o XML da DPS de forma dinâmica
export function montarXmlDps({
    idDps,
    tpAmb,
    serie,
    nDps,
    cLocEmi,
    cLocPrestacao,
    cnpjPrestador,
    imPrestador,
    documentoTomador,
    nomeTomador,
    cTribNac,
    descricaoServico,
    valorServico,
    tribISSQN = '1',
    tpRetISSQN = '1',
    verAplic = 'SistemaProprio_1.0',
    dataEmissao = new Date(),
    }) {
    const { dhEmi, dCompet } = obterDataHoraSaoPaulo(dataEmissao);
    const docTomadorLimpo = String(documentoTomador).replace(/\D/g, '');
    const tagTomadorDoc =
        docTomadorLimpo.length === 14
        ? `<CNPJ>${docTomadorLimpo}</CNPJ>`
        : `<CPF>${docTomadorLimpo}</CPF>`;

    return `<?xml version="1.0" encoding="UTF-8"?>
    <DPS xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.00">
        <infDPS Id="${escaparXml(idDps)}">
            <tpAmb>${escaparXml(tpAmb)}</tpAmb>
            <dhEmi>${dhEmi}</dhEmi>
            <verAplic>${escaparXml(verAplic)}</verAplic>
            <serie>${Number(serie)}</serie>
            <nDPS>${Number(nDps)}</nDPS>
            <dCompet>${dCompet}</dCompet>
            <tpEmit>1</tpEmit>
            <cLocEmi>${escaparXml(cLocEmi)}</cLocEmi>
            <prest>
            <CNPJ>${String(cnpjPrestador).replace(/\D/g, '')}</CNPJ>
            <IM>${escaparXml(imPrestador)}</IM>
            </prest>
            <toma>
            ${tagTomadorDoc}
            <xNome>${escaparXml(nomeTomador)}</xNome>
            </toma>
            <serv>
            <locPrest>
                <cLocPrestacao>${escaparXml(cLocPrestacao ?? cLocEmi)}</cLocPrestacao>
            </locPrest>
            <cServ>
                <cTribNac>${escaparXml(cTribNac)}</cTribNac>
                <xDescServ>${escaparXml(descricaoServico)}</xDescServ>
            </cServ>
            </serv>
            <valores>
            <vServPrest>
                <vServ>${Number(valorServico).toFixed(2)}</vServ>
            </vServPrest>
            <trib>
                <tribMun>
                <tribISSQN>${escaparXml(tribISSQN)}</tribISSQN>
                <tpRetISSQN>${escaparXml(tpRetISSQN)}</tpRetISSQN>
                </tribMun>
            </trib>
            </valores>
        </infDPS>
    </DPS>`;
}

// 3. Assinar digitalmente o elemento infDPS via XMLDSIG
export function assinarXmlDps(xml, idDps, privateKeyPem, certificatePem) {
    const certLimpo = certificatePem
        .replace(/-----BEGIN CERTIFICATE-----/g, '')
        .replace(/-----END CERTIFICATE-----/g, '')
        .replace(/\r?\n|\r/g, '');

    const sig = new SignedXml({
        privateKey: privateKeyPem,
        publicCert: certificatePem,
        signatureAlgorithm: 'http://www.w3.org/2001/04/xmldsig-more#rsa-sha256',
        canonicalizationAlgorithm: 'http://www.w3.org/TR/2001/REC-xml-c14n-20010315',
    });

    sig.addReference({
        xpath: "//*[local-name(.)='infDPS']",
        uri: `#${idDps}`,
        transforms: [
        'http://www.w3.org/2000/09/xmldsig#enveloped-signature',
        'http://www.w3.org/TR/2001/REC-xml-c14n-20010315',
        ],
        digestAlgorithm: 'http://www.w3.org/2001/04/xmlenc#sha256',
    });

    sig.keyInfoProvider = {
        getKeyInfo: () => `<X509Data><X509Certificate>${certLimpo}</X509Certificate></X509Data>`,
    };

    sig.computeSignature(xml, {
        location: { reference: "//*[local-name(.)='infDPS']", action: 'after' },
    });

    return sig.getSignedXml();
}

// 4. Compactar em GZip + Base64 e enviar via HTTPS com mTLS
export function enviarDpsRecepcao({
    hostname,
    path,
    pfxBuffer,
    senhaPfx,
    xmlAssinado,
    minVersion = 'TLSv1.2',
    maxVersion = 'TLSv1.3',
    timeoutMs = 15000,
    }) {
    const xmlGzipBase64 = zlib.gzipSync(Buffer.from(xmlAssinado, 'utf8')).toString('base64');
    const payload = JSON.stringify({ dpsXmlGZipB64: xmlGzipBase64 });

    const options = {
        hostname,
        port: 443,
        path,
        method: 'POST',
        pfx: pfxBuffer,
        passphrase: senhaPfx,
        ca: montarListaCa(),
        minVersion,
        maxVersion,
        headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(payload),
        },
    };

    return new Promise((resolve, reject) => {
        const req = https.request(options, (res) => {
        let raw = '';
        res.on('data', (chunk) => (raw += chunk));
        res.on('end', () => {
            let parsed = raw;
            try {
            parsed = JSON.parse(raw);
            } catch {
            // Mantém texto bruto caso a resposta não seja JSON
            }
            resolve({ status: res.statusCode, body: parsed });
        });
        });

        req.setTimeout(timeoutMs, () => {
        req.destroy(new Error(`Timeout após ${timeoutMs}ms ao conectar em ${hostname}${path}`));
        });

        req.on('error', reject);
        req.write(payload);
        req.end();
    });
}

// 5. Função dinâmica completa para emitir a DPS/NFS-e
export async function emitirNfseNacional(params) {
    const ambiente = params.ambiente || 'homologacao';
    const endpoint = ENDPOINTS[ambiente];

    if (!endpoint) {
        throw new Error(`Ambiente inválido: "${ambiente}". Use "homologacao" ou "producao".`);
    }

    const cLocEmi = params.cLocEmi || '3514403'; // Dracena/SP por padrão
    const serie = params.serie || 1;
    const nDps = params.nDps;

    if (!nDps) {
        throw new Error('O número da DPS ("nDps") é obrigatório.');
    }

    const { privateKeyPem, certificatePem, pfxBuffer } = carregarCertificadoA1(
        params.caminhoPfx,
        params.senhaPfx
    );

    const idDps = gerarIdDps({
        cLocEmi,
        documentoPrestador: params.cnpjPrestador,
        serie,
        nDps,
    });

    const xml = montarXmlDps({
        ...params,
        idDps,
        tpAmb: endpoint.tpAmb,
        cLocEmi,
        serie,
        nDps,
    });

    const xmlAssinado = assinarXmlDps(xml, idDps, privateKeyPem, certificatePem);

    return enviarDpsRecepcao({
        hostname: params.hostnameOverride || endpoint.hostname,
        path: params.pathOverride || endpoint.path,
        pfxBuffer,
        senhaPfx: params.senhaPfx,
        xmlAssinado,
        minVersion: params.minVersion || 'TLSv1.2',
        maxVersion: params.maxVersion || 'TLSv1.3',
        timeoutMs: params.timeoutMs || 15000,
    });
}

// --- Exemplo de chamada dinâmica ---
export async function exemploUso() {
    const resultado = await emitirNfseNacional({
        ambiente: 'homologacao', // 'homologacao' | 'producao'
        caminhoPfx: process.env.CERT_PFX_PATH,
        senhaPfx: process.env.CERT_PFX_PASSWORD,
        cLocEmi: '3514403', // Dracena/SP
        cLocPrestacao: '3514403',
        cnpjPrestador: '12345678000199',
        imPrestador: '12345',
        serie: 1,
        nDps: 10, // Você pode passar o próximo número vindo do seu banco de dados
        documentoTomador: '98765432000110',
        nomeTomador: 'Cliente Exemplo LTDA',
        cTribNac: '010701',
        descricaoServico: 'Locação/prestação de serviço em Dracena - teste homologação',
        valorServico: 250.0,
        tribISSQN: '1',
        tpRetISSQN: '1',
        verAplic: 'ERP_Dracena_1.0',
    });

    console.log('Status HTTP:', resultado.status);
    console.log('Retorno:', resultado.body);
}