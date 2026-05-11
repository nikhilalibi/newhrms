## Packages
react-dropzone | Required for file uploads in tasks
framer-motion | Required for smooth page transitions and beautiful animations

## Notes
Tailwind Config - extend fontFamily:
fontFamily: {
  sans: ["var(--font-sans)"],
  display: ["var(--font-display)"],
}
We are using Plus Jakarta Sans for body and Outfit for display headings to create a modern, clean corporate feel.
File uploads expect POST /api/upload with multipart/form-data.
