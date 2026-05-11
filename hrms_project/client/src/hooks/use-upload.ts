import { useMutation } from "@tanstack/react-query";
import { api } from "@shared/routes";

export function useUpload() {
  return useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append("file", file);
      
      const res = await fetch(api.upload.file.path, {
        method: "POST",
        body: formData,
      });
      
      if (!res.ok) throw new Error("File upload failed");
      return res.json() as Promise<{ url: string }>;
    }
  });
}
