// --- הפניות לאלמנטים ב-DOM ---
const uploadArea = document.getElementById('upload-area');
const imageInput = document.getElementById('image-input');
const loadingArea = document.getElementById('loading-area');
const resultsArea = document.getElementById('results-area');
const errorArea = document.getElementById('error-area');
const errorMessage = document.getElementById('error-message');

const originalPreview = document.getElementById('original-preview');
const processedPreview = document.getElementById('processed-preview');
const downloadBtn = document.getElementById('download-btn');
const resetBtn = document.getElementById('reset-btn');

// --- הגדרות ---
// !!! חשוב: זוהי כתובת זמנית. נחליף אותה בכתובת האמיתית של השרת שלנו בשלב ד'.
const BACKEND_API_URL = 'https://lotzi-my-awesome-remover.hf.space/api/remove-background'; 

// --- פונקציית הקסם לחיתוך שוליים שקופים ---
// זו הפונקציה שניתחנו מהתוסף המקורי. היא רצה בדפדפן של המשתמש.
function trimTransparency(canvas) {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return canvas;

    const width = canvas.width;
    const height = canvas.height;
    let imageData;
    try {
        imageData = ctx.getImageData(0, 0, width, height);
    } catch (e) {
        console.error("Failed to getImageData:", e);
        return canvas; // לא ניתן לחתוך
    }
    const data = imageData.data;
    let top = height, bottom = -1, left = width, right = -1;
    const alphaThreshold = 10; // התעלם מפיקסלים כמעט שקופים

    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const alpha = data[(y * width + x) * 4 + 3];
            if (alpha > alphaThreshold) {
                if (y < top) top = y;
                if (y > bottom) bottom = y;
                if (x < left) left = x;
                if (x > right) right = x;
            }
        }
    }

    if (left > right || top > bottom) {
        console.warn("trimTransparency: No opaque pixels found.");
        const emptyCanvas = document.createElement('canvas');
        emptyCanvas.width = 1;
        emptyCanvas.height = 1;
        return emptyCanvas;
    }

    const trimWidth = right - left + 1;
    const trimHeight = bottom - top + 1;

    const trimmedCanvas = document.createElement('canvas');
    trimmedCanvas.width = trimWidth;
    trimmedCanvas.height = trimHeight;
    const trimmedCtx = trimmedCanvas.getContext('2d');
    if (!trimmedCtx) return canvas;

    trimmedCtx.drawImage(canvas, left, top, trimWidth, trimHeight, 0, 0, trimWidth, trimHeight);

    console.log(`Trimmed canvas from ${width}x${height} to ${trimWidth}x${trimHeight}`);
    return trimmedCanvas;
}


// --- פונקציה ראשית לטיפול בהעלאת תמונה ---
async function handleImageUpload(event) {
    const file = event.target.files[0];
    if (!file) return;

    // --- 1. ולידציה בסיסית של הקובץ ---
    const allowedTypes = ['image/png', 'image/jpeg', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
        showError('סוג קובץ לא נתמך. נא לבחור קובץ PNG, JPG או WEBP.');
        return;
    }
    const maxSizeMB = 10;
    if (file.size > maxSizeMB * 1024 * 1024) {
        showError(`הקובץ גדול מדי. הגודל המקסימלי הוא ${maxSizeMB}MB.`);
        return;
    }
    
    // --- 2. עדכון הממשק למצב טעינה ---
    resetUI(true); // איפוס חלקי
    uploadArea.style.display = 'none';
    loadingArea.style.display = 'block';

    // הצגת תצוגה מקדימה של התמונה המקורית
    const originalImageUrl = URL.createObjectURL(file);
    originalPreview.src = originalImageUrl;

    // --- 3. שליחת התמונה לשרת ---
    const formData = new FormData();
    formData.append('file', file);

    try {
        const response = await fetch(BACKEND_API_URL, {
            method: 'POST',
            body: formData,
        });

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`שגיאת שרת (${response.status}): ${errorText}`);
        }

        // --- 4. קבלת התמונה ללא רקע וביצוע חיתוך ---
        const imageBlobWithoutBg = await response.blob();
        
        // טעינת התמונה מהשרת לאלמנט תמונה זמני
        const imageElement = await new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = URL.createObjectURL(imageBlobWithoutBg);
        });

        // ציור התמונה על קנבס זמני
        const canvas = document.createElement('canvas');
        canvas.width = imageElement.width;
        canvas.height = imageElement.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(imageElement, 0, 0);

        // הפעלת פונקציית החיתוך החכמה
        const trimmedCanvas = trimTransparency(canvas);

        // המרת הקנבס החתוך בחזרה ל-Blob
        const finalImageBlob = await new Promise(resolve => trimmedCanvas.toBlob(resolve, 'image/png'));
        
        const finalImageUrl = URL.createObjectURL(finalImageBlob);

        // --- 5. הצגת התוצאות ---
        processedPreview.src = finalImageUrl;
        downloadBtn.href = finalImageUrl;

        loadingArea.style.display = 'none';
        resultsArea.style.display = 'flex';
        resetBtn.style.display = 'block';

    } catch (error) {
        console.error('Error during image processing:', error);
        showError('אופס, משהו השתבש. נסה שוב מאוחר יותר.');
        URL.revokeObjectURL(originalImageUrl); // שחרור זיכרון
    }
}

// --- פונקציות עזר לממשק המשתמש ---
function showError(message) {
    loadingArea.style.display = 'none';
    errorArea.style.display = 'block';
    errorMessage.textContent = message;
    resetBtn.style.display = 'block';
}

function resetUI(isPartial = false) {
    // איפוס מלא
    if (!isPartial) {
        uploadArea.style.display = 'block';
        imageInput.value = null; // מאפשר בחירת אותו קובץ שוב
    }
    
    // שחרור זיכרון של תמונות ישנות
    if (originalPreview.src) URL.revokeObjectURL(originalPreview.src);
    if (processedPreview.src) URL.revokeObjectURL(processedPreview.src);

    originalPreview.src = '';
    processedPreview.src = '';
    
    // הסתרת כל האזורים הדינמיים
    loadingArea.style.display = 'none';
    resultsArea.style.display = 'none';
    errorArea.style.display = 'none';
    resetBtn.style.display = 'none';
}

// --- רישום מאזיני אירועים ---
imageInput.addEventListener('change', handleImageUpload);
resetBtn.addEventListener('click', () => resetUI());

// --- קריאה ראשונית לאיפוס הממשק ---

resetUI();

