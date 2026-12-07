import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { getRequestedBranchId } from '../utils/request-branch.util.js';
import { assertRequestedBranchAccess } from '../security/branch-scope.policy.js';
import { getActorContext, type RequestWithActor } from '../security/actor-context.js';

@Injectable()
export class WorkspaceMembershipGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<RequestWithActor>();
    const actor = getActorContext(req);

    if (actor.membershipStatus !== 'ACTIVE') {
      throw new UnauthorizedException('Workspace membership is not active');
    }

    if (req.user?.workspaceStatus && req.user.workspaceStatus !== 'ACTIVE') {
      throw new UnauthorizedException('Workspace is not active');
    }

    assertRequestedBranchAccess(actor, getRequestedBranchId(req));
    return true;
  }
}
