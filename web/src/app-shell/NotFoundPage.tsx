import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { usePageTitle } from '@/lib/usePageTitle'
import { EmptyState, buttonClasses } from '@/components/ui'

export function NotFoundPage() {
  usePageTitle('Not Found')

  return (
    <div className="max-w-xl mx-auto py-8">
      <EmptyState
        icon={<ArrowRight className="w-7 h-7" />}
        title="Page not found"
        description="The page you're looking for doesn't exist or has been moved."
        action={
          <Link to="/app" className={buttonClasses({ variant: 'primary' })}>
            Go to Dashboard
          </Link>
        }
      />
    </div>
  )
}
