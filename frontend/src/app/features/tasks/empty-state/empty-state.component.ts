import { Component, EventEmitter, Output } from '@angular/core';

@Component({
  selector: 'app-empty-state',
  standalone: true,
  templateUrl: './empty-state.component.html',
  styleUrl: './empty-state.component.scss'
})
export class EmptyStateComponent {
  @Output() createTask = new EventEmitter<void>();
  @Output() importJson = new EventEmitter<void>();
}
