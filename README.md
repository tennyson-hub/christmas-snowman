# ⛄ ตุ๊กตาหิมะแห่งคำอวยพร · Snowman Wishes

เว็บเทศกาลคริสต์มาส: ปั้นตุ๊กตาหิมะ 3D ของตัวเอง แล้วฝากคำอวยพรไว้กลางหิมะ
ใช้ได้ทั้งมือถือและคอม

- **Frontend:** Vite + Three.js
- **Database:** Supabase (ตาราง `snowmen`, ป้องกันด้วย RLS)
- **Hosting:** Vercel (deploy อัตโนมัติเมื่อ push ขึ้น `main`)

## รันในเครื่อง
```bash
npm install
npm run dev
```

## ตั้งค่า (ไม่บังคับ)
ค่าเริ่มต้นของ Supabase อยู่ใน `src/db.js` แล้ว ถ้าจะเปลี่ยน ให้ตั้ง Environment Variables ใน Vercel:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

## ช่องทางสนับสนุน
วางรูป QR ไว้ที่ `public/promptpay.png` แล้วปุ่ม "สนับสนุน" จะแสดงรูปนั้นเอง
