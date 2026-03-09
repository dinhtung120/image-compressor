const sharp = require('sharp');
const fs = require('fs-extra');
const path = require('path');
const glob = require('glob-promise');       // async glob
const { format } = require('date-fns');     // format datetime

// CẤU HÌNH (bạn có thể chỉnh sửa ở đây)
const inputFolder = './input';              // Thư mục chứa ảnh gốc
const outputFolder = './output';            // Thư mục lưu ảnh đã nén
const quality = 50;                         // Chất lượng nén (0-100), 75-85 thường đẹp + nhỏ
const targetFormat = 'avif';                // 'webp', 'avif', 'jpeg', 'png'...
const maxConcurrency = 6;                   // Số ảnh xử lý song song (4-8 là ổn trên hầu hết máy)

// Hàm chính
async function compressImages() {
    // Tạo thư mục output nếu chưa có
    await fs.ensureDir(outputFolder);

    // Tìm tất cả ảnh hỗ trợ (jpg, jpeg, png, gif, webp, avif) - không phân biệt hoa thường
    const files = await glob(`${inputFolder}/**/*.{jpg,jpeg,png,gif,webp,avif}`, { nocase: true });

    console.log(`Tìm thấy ${files.length} ảnh để nén...`);

    if (files.length === 0) {
        console.log('Không có ảnh nào trong thư mục input.');
        return;
    }

    // Dynamic import p-limit để fix lỗi ESM (p-limit hiện là ESM-only)
    const { default: pLimit } = await import('p-limit');
    const limit = pLimit(maxConcurrency);

    // Tạo danh sách các task (xử lý song song có giới hạn)
    const tasks = files.map(file => limit(async () => {
        const relativePath = path.relative(inputFolder, file);
        const dir = path.dirname(relativePath);
        const baseName = path.basename(file, path.extname(file)); // tên file không có phần mở rộng
        const ext = path.extname(file).toLowerCase();

        // Tạo datetime dạng YYYYMMDD_HHmmss
        const now = new Date();
        const datetime = format(now, 'yyyyMMdd_HHmmss');

        // Tên file mới: ten_cũ_quality_datetime.format
        const newFileName = `${baseName}_${quality}_${datetime}.${targetFormat}`;
        const outputDir = path.join(outputFolder, dir);
        const outputPath = path.join(outputDir, newFileName);

        // Bỏ qua nếu file đã tồn tại (tránh ghi đè)
        if (await fs.pathExists(outputPath)) {
            console.log(`Bỏ qua (đã tồn tại): ${relativePath} → ${newFileName}`);
            return;
        }

        // Tạo thư mục con nếu cần
        await fs.ensureDir(outputDir);

        try {
            let image = sharp(file);

            // Nếu muốn resize tự động, bỏ comment dòng dưới
            // image = image.resize({ width: 1920, withoutEnlargement: true, fit: 'inside' });

            let buffer;
            if (targetFormat === 'webp') {
                buffer = await image.webp({ quality, effort: 4 }).toBuffer(); // effort: 4 cân bằng tốc độ/chất lượng
            } else if (targetFormat === 'avif') {
                buffer = await image.avif({ quality, effort: 4 }).toBuffer();
            } else if (targetFormat === 'jpeg') {
                buffer = await image.jpeg({ quality, mozjpeg: true }).toBuffer();
            } else {
                buffer = await image.toFormat(targetFormat).toBuffer();
            }

            await fs.writeFile(outputPath, buffer);
            console.log(`Đã nén: ${relativePath} → ${newFileName}`);
        } catch (err) {
            console.error(`Lỗi khi nén ${relativePath}: ${err.message}`);
            // Không throw để các file khác vẫn tiếp tục
        }
    }));

    // Chạy tất cả task
    await Promise.all(tasks);

    console.log('Hoàn tất nén toàn bộ ảnh!');
}

// Chạy hàm và xử lý lỗi tổng
compressImages()
    .then(() => console.log('Process hoàn tất mà không crash.'))
    .catch(err => console.error('Lỗi tổng thể:', err.message));