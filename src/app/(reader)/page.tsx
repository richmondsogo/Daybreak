import { NewsletterSignupCard } from "@/components/newsletter-signup-card";
import { UiLabel } from "@/components/ui/typography";
import { formatDigestPreviewDate } from "@/lib/newsletter";

export const revalidate = 21600;

export default function ReaderEmptyState() {
  const previewDate = formatDigestPreviewDate();

  return (
    <div className="flex h-full items-center justify-center p-6">
      <NewsletterSignupCard
        previewDate={previewDate}
        className="w-full max-w-[580px]"
        fallback={
          <UiLabel as="p" className="text-muted-foreground">
            Select an article to read
          </UiLabel>
        }
      />
    </div>
  );
}
