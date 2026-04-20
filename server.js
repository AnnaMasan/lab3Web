const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors');

const app = express();
const PORT = 3000;

app.use(cors());
app.use(express.json()); // Щоб сервер розумів JSON у запитах

// Підключення до бази даних SQLite
const db = new sqlite3.Database('./blog.db', (err) => {
    if (err) {
        console.error('Помилка підключення до БД:', err.message);
    } else {
        console.log('Успішно підключено до бази даних SQLite.');
        
        // Створення таблиці користувачів
        db.run(`CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            full_name TEXT NOT NULL,
            email TEXT UNIQUE NOT NULL,
            gender TEXT,
            birth_date TEXT,
            password TEXT NOT NULL,
            registration_date DATETIME DEFAULT CURRENT_TIMESTAMP,
            status TEXT DEFAULT 'Активний'
        )`, (err) => {
            if (err) {
                console.error('Помилка створення таблиці users:', err.message);
            } else {
                console.log('Таблиця users готова до роботи.');
            }
        });
		
		// Таблиця дописів
        db.run(`CREATE TABLE IF NOT EXISTS posts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            title TEXT NOT NULL,
            content TEXT NOT NULL,
            image_url TEXT DEFAULT 'https://images.unsplash.com/photo-1498050108023-c5249f4df085?auto=format&fit=crop&w=600',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`);

        // Таблиця коментарів
        db.run(`CREATE TABLE IF NOT EXISTS comments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            post_id INTEGER NOT NULL,
            user_id INTEGER NOT NULL,
            content TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`);
    }
});

// Вказуємо серверу роздавати статичні файли з поточної папки
app.use(express.static(__dirname));

// Роут для реєстрації користувача
app.post('/api/register', (req, res) => {
    // Отримуємо дані з клієнта
    const { fullName, email, gender, birthDate, password } = req.body;

    // Базова перевірка, чи всі потрібні поля заповнені
    if (!fullName || !email || !password) {
        return res.status(400).json({ error: 'Будь ласка, заповніть всі обов\'язкові поля' });
    }

    // SQL-запит для додавання нового користувача
    const sql = `INSERT INTO users (full_name, email, gender, birth_date, password) VALUES (?, ?, ?, ?, ?)`;
    const params = [fullName, email, gender, birthDate, password];

    // Виконуємо запит
    db.run(sql, params, function(err) {
        if (err) {
            // Якщо користувач з таким email вже існує (спрацює UNIQUE в базі)
            if (err.message.includes('UNIQUE constraint failed')) {
                return res.status(400).json({ error: 'Користувач з такою поштою вже існує' });
            }
            return res.status(500).json({ error: 'Помилка сервера при реєстрації' });
        }
        
        // this.lastID містить ID новоствореного запису
        res.status(201).json({ message: 'Реєстрація успішна!', userId: this.lastID });
    });
});

// Роут для входу користувача
app.post('/api/login', (req, res) => {
    const { email, password } = req.body;

    // Перевіряємо, чи передані дані
    if (!email || !password) {
        return res.status(400).json({ error: 'Будь ласка, введіть email та пароль' });
    }

    // Шукаємо користувача з таким email та паролем у базі
    const sql = `SELECT * FROM users WHERE email = ? AND password = ?`;
    db.get(sql, [email, password], (err, row) => {
        if (err) {
            return res.status(500).json({ error: 'Помилка сервера при авторизації' });
        }
        
        // Якщо row порожній, значить такого користувача немає або пароль невірний
        if (!row) {
            return res.status(401).json({ error: 'Невірний email або пароль' });
        }

        // Якщо все ок, повертаємо успішну відповідь та ID користувача
        res.status(200).json({ 
            message: 'Вхід успішний!', 
            user: { 
                id: row.id,
                fullName: row.full_name
            } 
        });
    });
});

// Отримання даних профілю
app.get('/api/profile/:id', (req, res) => {
    const userId = req.params.id;
    
    // Шукаємо користувача за ID (пароль не дістаємо з бази задля безпеки)
    const sql = `SELECT id, full_name, email, gender, birth_date, registration_date, status FROM users WHERE id = ?`;
    
    db.get(sql, [userId], (err, row) => {
        if (err) {
            return res.status(500).json({ error: 'Помилка сервера' });
        }
        if (!row) {
            return res.status(404).json({ error: 'Користувача не знайдено' });
        }
        res.status(200).json(row);
    });
});

// Оновлення даних профілю
app.put('/api/profile/:id', (req, res) => {
    const userId = req.params.id;
    const { full_name, email, gender, birth_date } = req.body;

    const sql = `UPDATE users SET full_name = ?, email = ?, gender = ?, birth_date = ? WHERE id = ?`;
    const params = [full_name, email, gender, birth_date, userId];

    db.run(sql, params, function(err) {
        if (err) {
            return res.status(500).json({ error: 'Помилка оновлення профілю' });
        }
        res.status(200).json({ message: 'Профіль успішно оновлено!' });
    });
});

// Отримати всі дописи (з іменами авторів)
app.get('/api/posts', (req, res) => {
    const sql = `
        SELECT posts.*, users.full_name as author_name 
        FROM posts 
        JOIN users ON posts.user_id = users.id 
        ORDER BY posts.created_at DESC
    `;
    db.all(sql, [], (err, rows) => {
        if (err) return res.status(500).json({ error: 'Помилка отримання дописів' });
        res.json(rows);
    });
});

// Створити допис
app.post('/api/posts', (req, res) => {
    const { user_id, title, content, image_url } = req.body;
    if (!user_id || !title || !content) return res.status(400).json({ error: 'Заповніть всі поля' });

    const sql = `INSERT INTO posts (user_id, title, content, image_url) VALUES (?, ?, ?, ?)`;
    const img = image_url || 'https://images.unsplash.com/photo-1498050108023-c5249f4df085?auto=format&fit=crop&w=600';
    
    db.run(sql, [user_id, title, content, img], function(err) {
        if (err) return res.status(500).json({ error: 'Помилка створення допису' });
        res.json({ message: 'Допис створено', id: this.lastID });
    });
});

// Видалити допис (і всі його коментарі)
app.delete('/api/posts/:id', (req, res) => {
    const postId = req.params.id;
    const userId = req.body.user_id; // Перевіряємо, чи це автор

    db.get(`SELECT user_id FROM posts WHERE id = ?`, [postId], (err, row) => {
        if (!row || row.user_id != userId) return res.status(403).json({ error: 'Немає прав на видалення' });
        
        db.run(`DELETE FROM comments WHERE post_id = ?`, [postId]); // Видаляємо коментарі
        db.run(`DELETE FROM posts WHERE id = ?`, [postId], (err) => {
            if (err) return res.status(500).json({ error: 'Помилка видалення' });
            res.json({ message: 'Допис видалено' });
        });
    });
});

// Отримати коментарі для конкретного допису
app.get('/api/posts/:id/comments', (req, res) => {
    const sql = `
        SELECT comments.*, users.full_name as author_name 
        FROM comments 
        JOIN users ON comments.user_id = users.id 
        WHERE post_id = ? 
        ORDER BY comments.created_at ASC
    `;
    db.all(sql, [req.params.id], (err, rows) => {
        if (err) return res.status(500).json({ error: 'Помилка отримання коментарів' });
        res.json(rows);
    });
});

// Додати коментар
app.post('/api/comments', (req, res) => {
    const { post_id, user_id, content } = req.body;
    if (!content) return res.status(400).json({ error: 'Коментар не може бути порожнім' });

    db.run(`INSERT INTO comments (post_id, user_id, content) VALUES (?, ?, ?)`, 
        [post_id, user_id, content], function(err) {
        if (err) return res.status(500).json({ error: 'Помилка додавання коментаря' });
        res.json({ message: 'Коментар додано' });
    });
});

// Видалити коментар
app.delete('/api/comments/:id', (req, res) => {
    const commentId = req.params.id;
    const userId = req.body.user_id;

    db.run(`DELETE FROM comments WHERE id = ? AND user_id = ?`, [commentId, userId], function(err) {
        if (err || this.changes === 0) return res.status(403).json({ error: 'Немає прав або помилка' });
        res.json({ message: 'Коментар видалено' });
    });
});

// Запуск сервера
app.listen(PORT, () => {
    console.log(`Сервер запущено на порту ${PORT}`);
});