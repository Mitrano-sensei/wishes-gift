import { getAuth } from 'firebase/auth';
import { app } from '../lib/firebase';

// Lives in the admin chunk so normal visitors never download the Auth SDK.
export const auth = getAuth(app);
