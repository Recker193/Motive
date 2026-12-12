import { usePageTitle } from '@/lib/usePageTitle'
import { EmptyState } from '@/components/ui'
import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'

export function NotFoundPage() {
  usePageTitle('Not Found')

  return (
    <EmptyState
      icon={<ArrowRight className="w-8 h-8" />}
      title="Page not found"
      description="The page you're looking for doesn't exist or has been moved."
      action={
        <Link to="/">
          <button className="inline-flex items-center gap-2 px-4 py-2 bg-accent text-accent-contrast rounded-md hover:bg-accent-strong transition-colors">
            Go to Dashboard
          </button>
        </Link>
      }
    />
  )
}
