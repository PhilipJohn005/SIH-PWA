const express = require('express');
const supabase = require('./db');
const multer = require('multer');
const mammoth = require('mammoth');
const path = require("path");
const fs = require("fs");
const cors=require('cors')

const app = express();

const upload = multer({ dest: "uploads/" });
app.use(cors());
app.use(express.json());

app.post('/upload', upload.single("file"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "no file uploaded" });

    const { title, subject, week } = req.body;
    const filePath = req.file.path;
    const origName = req.file.originalname || "";

    // Ensure it's a .docx
    const ext = path.extname(origName).toLowerCase();
    if (ext !== ".docx") {
      return res.status(400).json({ error: "please upload a .docx file", origName, ext });
    }

    const stats = await fs.promises.stat(filePath);
    if (!stats.size) return res.status(400).json({ error: "uploaded file is empty", size: stats.size });

    // Convert Word -> HTML
    const buffer = await fs.promises.readFile(filePath);
    const result = await mammoth.convertToHtml({ buffer });
    const html = result.value;

    console.log("Mammoth messages:", result.messages);
    console.log("Generated HTML length:", (html || "").length);

    // Save to Supabase
    const { data, error } = await supabase
      .from("lessons")
      .insert([{ title, content: html, week, subject }])
      .select();

    if (error) return res.status(400).json({ error: error.message });

    // cleanup file
    fs.unlink(filePath, () => {});

    res.json(data[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});



app.get("/lessons", async (req, res) => {
  const { data, error } = await supabase.from("lessons").select("*").order("id", { ascending: false }).limit(1);
  if (error) return res.status(400).json({ error: error.message });
  res.json(data);
});

// Fetch single lesson
app.get("/lessons/:id", async (req, res) => {
  const { id } = req.params;
  const { data, error } = await supabase.from("lessons").select("*").eq("id", id).single();
  if (error) return res.status(400).json({ error: error.message });
  res.json(data);
});

// Save quiz
app.post("/quizzes", async (req, res) => {
  const { lesson_id, data: quizData } = req.body;
  const { data, error } = await supabase
    .from("quizzes")
    .insert([{ lesson_id, data: quizData }])
    .select();

  if (error) return res.status(400).json({ error: error.message });
  res.json(data[0]);
});

/*
app.post("/publish", async (req, res) => {
  const { subject, week } = req.body;

  // 1. Get lessons for this subject + week
  const { data: lessons, error: lessonError } = await supabase
    .from("lessons")
    .select("*")
    .eq("subject", subject)
    .eq("week", week);

  if (lessonError) return res.status(400).json({ error: lessonError.message });

  const lessonIds = lessons.map(l => l.id);

  // 2. Get quizzes only for those lessons
  const { data: quizzes, error: quizError } = await supabase
    .from("quizzes")
    .select("*")
    .in("lesson_id", lessonIds);

  if (quizError) return res.status(400).json({ error: quizError.message });

  // 3. Build manifest
  const manifest = {
    subject,
    week,
    lessons,
    quizzes
  };

  // 4. Save manifest
  const { error: insertError } = await supabase
    .from("manifests")
    .insert([{ subject, week, json: manifest }]);

  if (insertError) return res.status(400).json({ error: insertError.message });

  res.json(manifest);
});

*/


app.post("/publish", async (req, res) => {
  const { subject, week } = req.body;

  const { data: lessons } = await supabase
    .from("lessons")
    .select("*")
    .eq("subject", subject)
    .eq("week", week);

  const { data: quizzes } = await supabase
    .from("quizzes")
    .select("*");

  const manifest = {
    subject,
    week,
    lessons,
    quizzes
  };

  const { data, error } = await supabase
    .from("manifests")
    .insert([{ subject, week, json: manifest }])
    .select();

  if (error) return res.status(400).json({ error: error.message });
  res.json(manifest);
});

app.get("/manifest/:subject/:week", async (req, res) => {
  const { subject, week } = req.params;
  const { data, error } = await supabase
    .from("manifests")
    .select("json")
    .eq("subject", subject)
    .eq("week", week)
    .order("created_at", { ascending: false })
    .limit(1);

  if (error) return res.status(400).json({ error: error.message });
  if (data.length === 0) return res.status(404).json({ error: "Not found" });
  res.json(data[0].json);
});

app.post("/progress", async (req, res) => {
  const { student, quiz_id, answers, score } = req.body;
  const { data, error } = await supabase
    .from("progress")
    .upsert([{ student, quiz_id, answers, score }], { onConflict: "student,quiz_id" })
    .select();

  if (error) return res.status(400).json({ error: error.message });
  res.json(data[0]);
});

app.listen(3000,()=>{
    console.log("Running on 3000")
})