import { Component, EventEmitter, Input, Output } from '@angular/core';

@Component({
  selector: 'app-error-alert',
  standalone: true,
  templateUrl: './error-alert.component.html',
  styleUrl: './error-alert.component.scss'
})
export class ErrorAlertComponent {
  @Input({ required: true }) title = '';
  @Input({ required: true }) text = '';
  @Input() showRetry = true;
  @Output() retry = new EventEmitter<void>();
  @Output() closeAlert = new EventEmitter<void>();
}
