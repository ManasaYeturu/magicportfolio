import { createRequire } from "node:module";
import {
  ParsedResumeDataSchema,
  type ParsedResumeData,
} from "@magicportfolio/contracts";
import { ImportSource } from "@prisma/client";
import mammoth from "mammoth";
import { env } from "../config/env.js";
import { AppError } from "../utils/errors.js";

const require = createRequire(import.meta.url);

type PdfParseFn = (buffer: Buffer) => Promise<{ text: string }>;

function getPdfParse(): PdfParseFn {
  // Load internal implementation directly to bypass pdf-parse's ESM self-test entrypoint.
  return require("pdf-parse/lib/pdf-parse.js") as PdfParseFn;
}

const SECTION_HEADINGS: Array<{
  key:
    | "summary"
    | "skills"
    | "experience"
    | "education"
    | "projects"
    | "certifications";
  pattern: RegExp;
}> = [
  {
    key: "summary",
    pattern:
      /^(summary|professional summary|about|about me|profile|objective)\b[:\s]*$/i,
  },
  {
    key: "skills",
    pattern:
      /^(skills|technical skills|core competencies|technologies|tech stack)\b[:\s]*$/i,
  },
  {
    key: "experience",
    pattern:
      /^(experience|work experience|employment|professional experience|career history)\b[:\s]*$/i,
  },
  {
    key: "education",
    pattern: /^(education|academic background|qualifications)\b[:\s]*$/i,
  },
  {
    key: "projects",
    pattern: /^(projects|selected projects|key projects|personal projects)\b[:\s]*$/i,
  },
  {
    key: "certifications",
    pattern: /^(certifications|certificates|licenses)\b[:\s]*$/i,
  },
];

function detectHeading(
  line: string
): (typeof SECTION_HEADINGS)[number]["key"] | null {
  const normalized = line.replace(/[:\-–—_]+$/g, "").trim();
  for (const item of SECTION_HEADINGS) {
    if (item.pattern.test(normalized)) {
      return item.key;
    }
  }
  return null;
}

export function parseResumeText(rawText: string): ParsedResumeData {
  const cleanedLines = rawText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const nonWhitespaceCount = cleanedLines.join("").replace(/\s+/g, "").length;
  if (nonWhitespaceCount < 20) {
    return ParsedResumeDataSchema.parse({
      warnings: [
        "No extractable text was found (this may be a scanned or image-based document). Please enter your details manually.",
      ],
    });
  }

  const fullText = cleanedLines.join("\n");

  const emailMatch = fullText.match(
    /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/
  );
  const phoneMatch = fullText.match(
    /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4})/
  );
  const urlMatches = fullText.match(/https?:\/\/[^\s)>,;]+/gi) ?? [];

  const links = Array.from(new Set(urlMatches))
    .slice(0, 10)
    .map((url) => {
      let label = "Website";
      if (/github\.com/i.test(url)) label = "GitHub";
      else if (/linkedin\.com/i.test(url)) label = "LinkedIn";
      return { label, url };
    });

  // Bucket lines into sections
  const buckets: Record<
    "header" | "summary" | "skills" | "experience" | "education" | "projects" | "certifications",
    string[]
  > = {
    header: [],
    summary: [],
    skills: [],
    experience: [],
    education: [],
    projects: [],
    certifications: [],
  };

  let currentSection: keyof typeof buckets = "header";
  for (const line of cleanedLines) {
    const heading = detectHeading(line);
    if (heading) {
      currentSection = heading;
      continue;
    }
    buckets[currentSection].push(line);
  }

  // First non-contact header line is usually the candidate's name
  const headerTextLines = buckets.header.filter(
    (line) =>
      !line.includes("@") &&
      !/https?:\/\//i.test(line) &&
      line.length <= 80
  );
  const fullName = headerTextLines[0] ?? "";
  const headline = headerTextLines[1] ?? "";

  const skills = Array.from(
    new Set(
      buckets.skills
        .join(", ")
        .split(/[,|•·/]+/)
        .map((s) => s.replace(/^[-*]\s*/, "").trim())
        .filter((s) => s.length > 0 && s.length <= 60)
    )
  ).slice(0, 60);

  const experience =
    buckets.experience.length > 0
      ? [
          {
            company: "",
            role: buckets.experience[0].slice(0, 160),
            period: "",
            location: "",
            description: buckets.experience.slice(1).join("\n").slice(0, 4000),
          },
        ]
      : [];

  const education =
    buckets.education.length > 0
      ? [
          {
            institution: buckets.education[0].slice(0, 160),
            degree: (buckets.education[1] ?? "").slice(0, 160),
            period: "",
            details: buckets.education.slice(2).join("\n").slice(0, 2000),
          },
        ]
      : [];

  const projects =
    buckets.projects.length > 0
      ? [
          {
            name: buckets.projects[0].slice(0, 160),
            description: buckets.projects.slice(1).join("\n").slice(0, 3000),
            url: "",
            technologies: [],
          },
        ]
      : [];

  const certifications = buckets.certifications
    .slice(0, 20)
    .map((line) => ({
      name: line.replace(/^[-*•]\s*/, "").slice(0, 160),
      issuer: "",
      date: "",
    }));

  return ParsedResumeDataSchema.parse({
    fullName,
    headline,
    email: emailMatch ? emailMatch[0] : "",
    phone: phoneMatch ? phoneMatch[0].trim() : "",
    location: "",
    summary: buckets.summary.join(" ").slice(0, 5000),
    skills,
    experience,
    education,
    projects,
    certifications,
    links,
    warnings: [],
  });
}

export async function extractAndParseResume(
  source: ImportSource,
  buffer: Buffer
): Promise<ParsedResumeData> {
  try {
    let rawText = "";
    if (source === ImportSource.RESUME_PDF) {
      const pdfParse = getPdfParse();
      // Copy into an isolated Uint8Array (byteOffset === 0) so pdf.js never reads Node's Buffer slab pool.
      const pdfBytes = new Uint8Array(buffer.byteLength);
      pdfBytes.set(buffer);
      const result = await pdfParse(pdfBytes as unknown as Buffer);
      rawText = result.text ?? "";
    } else if (source === ImportSource.RESUME_DOCX) {
      const result = await mammoth.extractRawText({ buffer });
      rawText = result.value ?? "";
    } else {
      throw new AppError(
        400,
        "UNSUPPORTED_IMPORT_SOURCE",
        "Unsupported import source."
      );
    }

    return parseResumeText(rawText);
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    throw new AppError(
      400,
      "DOCUMENT_PARSE_FAILED",
      "Unable to parse the uploaded document. Please verify it is not corrupted or password-protected.",
      env.nodeEnv === "test" && error instanceof Error
        ? { reason: error.message }
        : undefined
    );
  }
}
