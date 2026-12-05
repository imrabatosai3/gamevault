require("dotenv").config();
const express = require("express");
const session = require("express-session");
const SQLiteStore = require("connect-sqlite3")(session);
const Database = require("better-sqlite3");
const bcrypt = require("bcryptjs");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");

const app = express();
const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const DATA = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, "data");
const UPLOADS = path.join(DATA, "uploads");
fs.mkdirSync(DATA, { recursive: true });
fs.mkdirSync(UPLOADS, { recursive: true });

const db = new Database(path.join(DATA, "gamevault.sqlite"));
db.pragma("journal_mode = WAL");
db.exec(`
CREATE TABLE IF NOT EXISTS users (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 email TEXT UNIQUE NOT NULL,
 password_hash TEXT NOT NULL,
 role TEXT NOT NULL DEFAULT 'user',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS games (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 title TEXT NOT NULL,
 slug TEXT UNIQUE NOT NULL,
 category TEXT NOT NULL,
 developer TEXT DEFAULT '',
 release_date TEXT DEFAULT '',
 description TEXT NOT NULL,
 cover TEXT DEFAULT '',
 screenshots TEXT DEFAULT '[]',
 official_url TEXT DEFAULT '',
 download_url TEXT DEFAULT '',
 featured INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
`);
const count = db.prepare("SELECT COUNT(*) AS n FROM games").get().n;
if (!count) {
 const seed = [
  ["Cyberpunk 2077","cyberpunk-2077","RPG","CD Projekt Red","2020-12-10","Explore Night City in a story-driven open-world role-playing game.","https://images.unsplash.com/photo-1605899435973-ca2d1a8861cf?w=900","https://www.cyberpunk.net/",1],
  ["Red Dead Redemption 2","red-dead-redemption-2","Adventure","Rockstar Games","2018-10-26","An epic western adventure set in a vast and detailed open world.","https://images.unsplash.com/photo-1511512578047-dfb367046420?w=900","https://www.rockstargames.com/reddeadredemption2",1],
  ["Elden Ring","elden-ring","RPG","FromSoftware","2022-02-25","Journey through a mysterious fantasy world filled with discovery and formidable foes.","https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=900","https://www.eldenring.jp/",0],
  ["Forza Horizon 5","forza-horizon-5","Racing","Playground Games","2021-11-09","Explore the vibrant landscapes of Mexico in an open-world racing experience.","https://images.unsplash.com/photo-1492144534655-ae79c964c9d7?w=900","https://forza.net/horizon",0],
  ["Grand Theft Auto V","grand-theft-auto-v","Action","Rockstar Games","2013-09-17","A sprawling open-world action game set in Los Santos.","https://images.unsplash.com/photo-1519608487953-e999c86e7455?w=900","https://www.rockstargames.com/gta-v",0],
  ["Assassin's Creed Valhalla","assassins-creed-valhalla","Adventure","Ubisoft","2020-11-10","Lead Viking raids and build a settlement in a historical action adventure.","https://images.unsplash.com/photo-1518709594023-6eab9bab7b23?w=900","https://www.ubisoft.com/",0]
 ];
 const insert = db.prepare(`INSERT INTO games
 (title,slug,category,developer,release_date,description,cover,official_url,featured)
 VALUES (?,?,?,?,?,?,?,?,?)`);
 const tx = db.transaction(rows => rows.forEach(row => insert.run(...row)));
 tx(seed);
}

(async () => {
 const adminEmail = (process.env.ADMIN_EMAIL || "admin@example.com").toLowerCase();
 const adminPassword = process.env.ADMIN_PASSWORD || "ChangeThisPassword123!";
 const existing = db.prepare("SELECT id FROM users WHERE email=?").get(adminEmail);
 if (!existing) {
   const hash = await bcrypt.hash(adminPassword, 12);
   db.prepare("INSERT INTO users(email,password_hash,role) VALUES(?,?,?)").run(adminEmail, hash, "admin");
   console.log(`Admin account created: ${adminEmail}`);
 }
})();

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(session({
 secret: process.env.SESSION_SECRET || "development-secret-change-me",
 resave: false, saveUninitialized: false,
 store: new SQLiteStore({ db: "sessions.sqlite", dir: DATA }),
 cookie: { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 1000*60*60*8 }
}));
app.use("/uploads", express.static(UPLOADS));
app.use(express.static(path.join(ROOT, "public")));

const loginLimiter = rateLimit({ windowMs: 15*60*1000, limit: 10, standardHeaders: true, legacyHeaders: false });
const clean = s => String(s || "").trim();
const slugify = s => clean(s).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,70);
const isHttpUrl = s => { try { const u = new URL(s); return ["http:","https:"].includes(u.protocol); } catch { return false; } };
function auth(req,res,next) { if (!req.session.user) return res.status(401).json({error:"Please sign in."}); next(); }
function admin(req,res,next) { if (!req.session.user || req.session.user.role !== "admin") return res.status(403).json({error:"Admin access required."}); next(); }
function publicGame(g) { return {...g, screenshots: JSON.parse(g.screenshots || "[]")}; }

app.get("/api/me",(req,res)=>res.json({user:req.session.user || null}));
app.post("/api/register", async (req,res)=>{
 const email=clean(req.body.email).toLowerCase(), password=String(req.body.password || "");
 if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length<10) return res.status(400).json({error:"Enter a valid email and a password of at least 10 characters."});
 try {
  const hash=await bcrypt.hash(password,12);
  const result=db.prepare("INSERT INTO users(email,password_hash) VALUES(?,?)").run(email,hash);
  req.session.user={id:result.lastInsertRowid,email,role:"user"};
  res.json({user:req.session.user});
 } catch { res.status(409).json({error:"An account with that email already exists."}); }
});
app.post("/api/login",loginLimiter,async (req,res)=>{
 const email=clean(req.body.email).toLowerCase(), password=String(req.body.password || "");
 const user=db.prepare("SELECT * FROM users WHERE email=?").get(email);
 if (!user || !(await bcrypt.compare(password,user.password_hash))) return res.status(401).json({error:"Email or password is incorrect."});
 req.session.regenerate(err=>{
  if(err) return res.status(500).json({error:"Could not start session."});
  req.session.user={id:user.id,email:user.email,role:user.role};
  res.json({user:req.session.user});
 });
});
app.post("/api/logout",(req,res)=>req.session.destroy(()=>res.json({ok:true})));

app.get("/api/games",(req,res)=>{
 const q=clean(req.query.q), category=clean(req.query.category), featured=req.query.featured;
 let sql="SELECT * FROM games WHERE 1=1", args=[];
 if(q){sql+=" AND (title LIKE ? OR developer LIKE ? OR description LIKE ?)";args.push(`%${q}%`,`%${q}%`,`%${q}%`);}
 if(category && category!=="All"){sql+=" AND category=?";args.push(category);}
 if(featured==="1") sql+=" AND featured=1";
 sql+=" ORDER BY featured DESC, created_at DESC, title COLLATE NOCASE";
 res.json(db.prepare(sql).all(...args).map(publicGame));
});
app.get("/api/games/:slug",(req,res)=>{
 const g=db.prepare("SELECT * FROM games WHERE slug=?").get(req.params.slug);
 if(!g) return res.status(404).json({error:"Game not found."});
 res.json(publicGame(g));
});

const storage=multer.diskStorage({
 destination:(req,file,cb)=>cb(null,UPLOADS),
 filename:(req,file,cb)=>cb(null,Date.now()+"-"+Math.random().toString(36).slice(2)+path.extname(file.originalname).toLowerCase())
});
const upload=multer({storage,limits:{fileSize:5*1024*1024},fileFilter:(req,file,cb)=>{
 if(!["image/jpeg","image/png","image/webp","image/gif"].includes(file.mimetype)) return cb(new Error("Only JPG, PNG, WEBP or GIF images are allowed."));
 cb(null,true);
}});
app.post("/api/admin/games",admin,upload.single("cover"),(req,res)=>{
 const b=req.body, title=clean(b.title), description=clean(b.description), category=clean(b.category);
 if(!title || !description || !category) return res.status(400).json({error:"Title, category and description are required."});
 const slug=slugify(title);
 if(!slug) return res.status(400).json({error:"Please provide a valid title."});
 const cover=req.file ? "/uploads/"+req.file.filename : (isHttpUrl(b.cover)?clean(b.cover):"");
 const official=isHttpUrl(b.official_url)?clean(b.official_url):"";
 const download=isHttpUrl(b.download_url)?clean(b.download_url):"";
 try {
  const info=db.prepare(`INSERT INTO games(title,slug,category,developer,release_date,description,cover,official_url,download_url,featured)
  VALUES(?,?,?,?,?,?,?,?,?,?)`).run(title,slug,category,clean(b.developer),clean(b.release_date),description,cover,official,download,b.featured==="1"?1:0);
  res.json({game:publicGame(db.prepare("SELECT * FROM games WHERE id=?").get(info.lastInsertRowid))});
 } catch { res.status(409).json({error:"A game with a similar title already exists."}); }
});
app.put("/api/admin/games/:id",admin,(req,res)=>{
 const b=req.body, id=Number(req.params.id);
 const old=db.prepare("SELECT * FROM games WHERE id=?").get(id);
 if(!old) return res.status(404).json({error:"Game not found."});
 const title=clean(b.title), description=clean(b.description), category=clean(b.category);
 if(!title || !description || !category) return res.status(400).json({error:"Title, category and description are required."});
 const cover=clean(b.cover)||old.cover;
 db.prepare(`UPDATE games SET title=?,slug=?,category=?,developer=?,release_date=?,description=?,cover=?,official_url=?,download_url=?,featured=? WHERE id=?`)
 .run(title,slugify(title)+"-"+id,category,clean(b.developer),clean(b.release_date),description,cover,isHttpUrl(b.official_url)?clean(b.official_url):"",isHttpUrl(b.download_url)?clean(b.download_url):"",b.featured?1:0,id);
 res.json({game:publicGame(db.prepare("SELECT * FROM games WHERE id=?").get(id))});
});
app.delete("/api/admin/games/:id",admin,(req,res)=>{
 const g=db.prepare("SELECT * FROM games WHERE id=?").get(Number(req.params.id));
 if(!g) return res.status(404).json({error:"Game not found."});
 if(g.cover.startsWith("/uploads/")) { const p=path.join(UPLOADS,path.basename(g.cover)); if(fs.existsSync(p)) fs.unlinkSync(p); }
 db.prepare("DELETE FROM games WHERE id=?").run(g.id);
 res.json({ok:true});
});
app.get("*",(req,res)=>res.sendFile(path.join(ROOT,"public","index.html")));
app.use((err,req,res,next)=>{ console.error(err); res.status(400).json({error:err.message || "Request failed."}); });

app.listen(PORT,()=>console.log(`GameVault running at http://localhost:${PORT}`));
