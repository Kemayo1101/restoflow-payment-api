// RestoFlow AI — Backend paiement GeniusPay
// Déployer sur Render.com (plan gratuit)

const https = require('https');
const http  = require('http');

const PORT    = process.env.PORT || 3000;
const GENIUS_PK = process.env.GENIUS_PK;
const GENIUS_SK = process.env.GENIUS_SK;

// Appel HTTPS natif vers GeniusPay
function callGeniusPay(payload) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(payload);
    const options = {
      hostname: 'pay.genius.ci',
      path:     '/api/v1/merchant/payments',
      method:   'POST',
      headers: {
        'X-API-Key':      GENIUS_PK,
        'X-API-Secret':   GENIUS_SK,
        'Content-Type':   'application/json',
        'Accept':         'application/json',
        'Content-Length': Buffer.byteLength(body)
      }
    };

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(data) }); }
        catch(e) { reject(new Error('Réponse GeniusPay invalide: ' + data.slice(0,100))); }
      });
    });
    req.on('error', e => reject(new Error('Connexion GeniusPay: ' + e.message)));
    req.setTimeout(15000, () => { req.destroy(); reject(new Error('Timeout GeniusPay')); });
    req.write(body);
    req.end();
  });
}

const server = http.createServer(async (req, res) => {
  // CORS — autorise restoflow-ai.netlify.app et tous les origines
  res.setHeader('Access-Control-Allow-Origin',  '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
  res.setHeader('Content-Type', 'application/json');

  // Preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(200); res.end(); return;
  }

  // Health check
  if (req.method === 'GET' && req.url === '/') {
    res.writeHead(200);
    res.end(JSON.stringify({ status: 'ok', service: 'RestoFlow Payment API' }));
    return;
  }

  // Paiement
  if (req.method === 'POST' && req.url === '/pay') {
    // Vérifie les clés
    if (!GENIUS_PK || !GENIUS_SK) {
      res.writeHead(500);
      res.end(JSON.stringify({ success: false, error: 'Clés GENIUS_PK / GENIUS_SK manquantes dans les variables d\'environnement Render.' }));
      return;
    }

    // Lit le body
    let rawBody = '';
    req.on('data', chunk => rawBody += chunk);
    req.on('end', async () => {
      try {
        const input = JSON.parse(rawBody || '{}');

        const payload = {
          amount:      input.amount      || 5000,
          currency:    'XOF',
          description: input.description || 'RestoFlow AI — Abonnement mensuel',
          success_url: input.success_url,
          error_url:   input.error_url,
        };
        if (input.customer) payload.customer = input.customer;
        if (input.metadata) payload.metadata = input.metadata;

        const { status, body: gpData } = await callGeniusPay(payload);

        if (!gpData.success) {
          res.writeHead(400);
          res.end(JSON.stringify({ success: false, error: gpData.message || gpData.error || 'Erreur GeniusPay', details: gpData }));
          return;
        }

        res.writeHead(200);
        res.end(JSON.stringify({
          success:      true,
          checkout_url: gpData.data?.checkout_url,
          payment_url:  gpData.data?.payment_url,
          reference:    gpData.data?.reference,
          amount:       gpData.data?.amount,
          fees:         gpData.data?.fees
        }));

      } catch(err) {
        res.writeHead(500);
        res.end(JSON.stringify({ success: false, error: err.message }));
      }
    });
    return;
  }

  // Route inconnue
  res.writeHead(404);
  res.end(JSON.stringify({ error: 'Route inconnue. Utilisez POST /pay' }));
});

server.listen(PORT, () => {
  console.log(`✅ RestoFlow Payment API démarré sur le port ${PORT}`);
  console.log(`   GENIUS_PK: ${GENIUS_PK ? '✅ configurée' : '❌ MANQUANTE'}`);
  console.log(`   GENIUS_SK: ${GENIUS_SK ? '✅ configurée' : '❌ MANQUANTE'}`);
});
