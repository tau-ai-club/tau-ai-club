// Dev helper: GET a REST path as a seeded person. node tests/support/q.mjs <persona> "<path>"
const [persona, path] = process.argv.slice(2);
const who = await (await fetch("http://127.0.0.1:3801/__who")).json();
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const tok = `${b64({ alg: "HS256" })}.${b64({ sub: who.authId[persona], email: who.personas[persona].email, role: "authenticated", aud: "authenticated", exp: 4102444800 })}.s`;
const r = await fetch("http://127.0.0.1:3801" + path, { headers: { authorization: `Bearer ${tok}` } });
console.log(r.status, (await r.text()).slice(0, 700));
