<img src="docs/logo.png" alt="qichu logo" width="160">

# qichu_edit

Windows'dagi **After Effects** va **Premiere Pro** uchun bepul panel: kundalik motion dizayn asboblari bitta joyda.

![qichu_edit paneli](docs/panel.png)

## Ichida nima bor

- **Music, SFX:** papkalaringdagi tovushlarni eshitib, tayyor balandlik va fade bilan taymlaynga qo'shadi (AE va Premiere)
- **Plugin FX:** effektlarni qidirish, sevimlilar, bir bosishda qo'llash (AE va Premiere)
- **Video:** Pexels'dagi bepul videolarni panel ichida qidirib, taymlaynga qo'shadi. Envato brauzerda ochiladi, yuklagan videong o'zi qo'shiladi (AE va Premiere)
- **Comps:** kompozitsiyani footage'i bilan saqlab, istalgan loyihada qayta ishlatish (AE)
- **Text, Glass, Backgrounds, Bounce, Flow, Morph:** matn animatsiyalari, shisha karta, gradient fonlar, keyframe egri chiziqlari va shakl morfingi (AE)

## O'rnatish

1. **Releases** bo'limidan `qichu_edit-Setup-x.x.x.exe` ni yukla.
2. After Effects va Premiere Pro'ni yop.
3. Faylni ochib, admin ruxsatini tasdiqla. Ko'k ogohlantirish chiqsa: **More info → Run anyway**. Sababi: `.exe` da raqamli imzo yo'q.
4. Dasturda **Window → Extensions → qichu_edit** ni och.

O'chirish: Windows sozlamalari → Ilovalar → qichu_edit.

## Bilib qo'y

- O'rnatuvchi Adobe'ning `PlayerDebugMode` sozlamasini yoqadi. Shundan keyin Adobe dasturlari istalgan imzosiz panelni ochadi, sozlama qichu_edit o'chirilganda ham yoqilgan qoladi. Qanday o'chirish [README.md](README.md) da yozilgan.
- **Save open comp** loyihani saqlab, yopib, qayta ochadi, Undo tarixi tozalanadi.
- Panel faqat **Video** bo'limida internetga chiqadi: qidiruv so'zing va kaliting Pexels'ga yuboriladi. Kalit `%APPDATA%\qichu_edit\video.json` da ochiq matn holida saqlanadi, **Sign out** uni o'chiradi. **Auto-add** yoqilganda panel yuklamalar papkasini kuzatadi.

Xato chiqsa, dastur versiyasi va panel pastidagi qizil yozuv screenshoti bilan **Issue** och.
