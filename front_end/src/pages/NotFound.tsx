import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { EmptyState } from '@/components/ui/primitives';

export default function NotFound() {
  return (
    <div className="panel">
      <EmptyState
        icon={<Compass className="h-6 w-6" />}
        title="Page not found"
        body="This address does not exist in the Irbid Silos system."
        action={
          <Link to="/" className="text-sm font-semibold text-accent hover:underline">
            Back to live readings
          </Link>
        }
      />
    </div>
  );
}
